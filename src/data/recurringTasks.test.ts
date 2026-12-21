import type { SQLiteDatabase } from 'expo-sqlite';
import type { SQLInputValue } from 'node:sqlite';
import type { RecurrenceRule } from '@/types/domain';
import { migrateDatabase } from './database';
import { getRoutineForEdit, listRoutineDates, openRoutineDate, saveRecurringTask, stopRecurringTask, updateRoutine } from './recurringTasks';
import { shiftDateKey } from './recurrence';
import { localDateKey } from './time';
import type { TaskInput, TaskRow } from './taskStorage';

jest.mock('expo-crypto', () => {
  const crypto = require('node:crypto');
  return {
    randomUUID: crypto.randomUUID,
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algorithm: string, input: string) => crypto.createHash('sha256').update(input).digest('hex'),
  };
});

let db: SQLiteDatabase;
let close: () => void;
const owner = 'guest';
const today = localDateKey();
const date = (offset: number) => shiftDateKey(today, offset);
const rule: RecurrenceRule = { frequency: 'daily', weekdays: [], startDate: date(-1), anchorDate: date(-1), endDate: null, missedPolicy: 'carry' };
const input: TaskInput = { title: 'Original', description: '', colorId: 'blue', subjectId: null, dueDate: rule.startDate, dueTime: '19:00' };

beforeEach(async () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const connection = new DatabaseSync(':memory:');
  close = () => connection.close();
  db = {
    execAsync: async (sql: string) => connection.exec(sql),
    getAllAsync: async (sql: string, ...args: SQLInputValue[]) => connection.prepare(sql).all(...args),
    getFirstAsync: async (sql: string, ...args: SQLInputValue[]) => connection.prepare(sql).get(...args) ?? null,
    runAsync: async (sql: string, ...args: SQLInputValue[]) => connection.prepare(sql).run(...args),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      connection.exec('BEGIN');
      try { await fn(); connection.exec('COMMIT'); }
      catch (error) { connection.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  await migrateDatabase(db);
});
afterEach(() => close?.());

const taskOn = async (day: string) => (await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE occurrence_date=? AND owner_id=?', day, owner))!;
const tally = () => db.getFirstAsync('SELECT (SELECT COUNT(*) FROM tasks) AS tasks, (SELECT COUNT(*) FROM sync_queue) AS queue');

it('does not generate months of dates for other routines when saving a routine that starts far ahead', async () => {
  await saveRecurringTask(db, owner, input, rule);
  const root = (await taskOn(today)).recurrence_root_id;
  const count = () => db.getFirstAsync('SELECT COUNT(*) AS total FROM tasks WHERE recurrence_root_id=?', root);
  const before = await count();
  await saveRecurringTask(db, owner, { ...input, title: 'Rotina futura', dueDate: date(90) }, { ...rule, startDate: date(90) });
  expect(await count()).toEqual(before);
  expect(await taskOn(date(90))).toMatchObject({ title: 'Rotina futura' });
});

it('lists future dates without writes and creates only the selected occurrence once', async () => {
  await saveRecurringTask(db, owner, input, rule);
  const root = (await taskOn(today)).recurrence_root_id!;
  const before = await tally() as { tasks: number; queue: number };
  const forecast = await listRoutineDates(db, owner, root, date(31), date(60));
  expect(forecast.occurrences.at(-1)).toMatchObject({ date: date(60), taskId: null });
  expect(await tally()).toEqual(before);
  expect((await listRoutineDates(db, 'different-owner', root, date(31), date(60))).occurrences).toEqual([]);
  expect(await openRoutineDate(db, 'different-owner', root, date(60), date(60))).toBeNull();
  const opened = await openRoutineDate(db, owner, root, date(60), date(60));
  expect(opened?.changed).toBe(true);
  expect(await tally()).toEqual({ tasks: before.tasks + 1, queue: before.queue + 1 });
  expect(await openRoutineDate(db, owner, root, date(60), date(60))).toEqual({ id: opened?.id, changed: false });
  expect(await tally()).toEqual({ tasks: before.tasks + 1, queue: before.queue + 1 });

  await saveRecurringTask(db, owner, { ...input, id: opened!.id, title: 'Exceção distante', dueDate: date(62) }, rule, 'only');
  const after = await listRoutineDates(db, owner, root, date(59), date(64));
  expect(after.occurrences.some((item) => item.date === date(60))).toBe(false);
  expect(after.occurrences).toContainEqual({ occurrenceDate: date(60), date: date(62), title: 'Exceção distante', time: '19:00', taskId: opened!.id });
  await stopRecurringTask(db, owner, opened!.id, 'only');
  expect((await listRoutineDates(db, owner, root, date(59), date(64))).occurrences.some((item) => item.occurrenceDate === date(60))).toBe(false);
  expect((await tally() as { tasks: number }).tasks).toBe(before.tasks + 1);
});

it('renames current and future rule segments without rewriting history or replacing scheduled settings', async () => {
  await saveRecurringTask(db, owner, input, rule);
  const root = (await taskOn(today)).recurrence_root_id!;
  await saveRecurringTask(db, owner, { ...input, id: (await taskOn(date(10))).id, dueDate: date(10), dueTime: '21:00' },
    { ...rule, startDate: date(10) }, 'following');
  const todayRow = await taskOn(today);
  await db.runAsync('UPDATE tasks SET completed=1, completed_at=? WHERE id=?', new Date().toISOString(), todayRow.id);
  const exception = await taskOn(date(2));
  await saveRecurringTask(db, owner, { ...input, id: exception.id, title: 'Exceção', dueDate: date(2) }, rule, 'only');
  await openRoutineDate(db, owner, root, date(70), date(70));

  const previous = await taskOn(date(-1));
  const draft = await getRoutineForEdit(db, owner, root);
  await updateRoutine(db, owner, draft, { ...draft.input, title: 'Novo nome' }, draft.rule);
  expect(await taskOn(date(-1))).toEqual(previous);
  expect(await taskOn(today)).toMatchObject({ title: 'Original', completed: 1, id: todayRow.id });
  expect(await taskOn(date(1))).toMatchObject({ title: 'Novo nome', due_time: '19:00' });
  expect(await taskOn(date(2))).toMatchObject({ title: 'Exceção', id: exception.id });
  expect(await taskOn(date(70))).toMatchObject({ title: 'Novo nome', due_time: '21:00' });
  expect((await listRoutineDates(db, owner, root, date(80), date(80))).occurrences).toEqual([
    { occurrenceDate: date(80), date: date(80), time: '21:00', title: 'Novo nome', taskId: null },
  ]);
  await expect(updateRoutine(db, owner, draft, { ...draft.input, title: 'Antigo' }, draft.rule)).rejects.toThrow('A rotina mudou');
});

it('applies a calendar change from today and respects its end in future previews', async () => {
  await saveRecurringTask(db, owner, input, rule);
  const root = (await taskOn(today)).recurrence_root_id!;
  const draft = await getRoutineForEdit(db, owner, root);
  await openRoutineDate(db, owner, root, date(70), date(70));
  await updateRoutine(db, owner, draft, draft.input, { ...draft.rule, frequency: 'weekly', weekdays: [new Date().getDay()], endDate: date(50) });
  const page = await listRoutineDates(db, owner, root, date(31), date(60));
  expect(page.occurrences.map((item) => item.date)).toEqual([date(35), date(42), date(49)]);
  expect(page.hasLaterDates).toBe(false);
  expect((await taskOn(date(70))).deleted_at).toBeTruthy();
});
