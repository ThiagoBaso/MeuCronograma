import type { SQLiteDatabase } from 'expo-sqlite';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import type { ColorId, MissedPolicy, RecurrenceFrequency, RecurrenceRule } from '@/types/domain';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { localDateKey, nextUpdatedAt } from './time';
import { occurrenceDates, shiftDateKey, validateRecurrence, weekdaysFromMask, weekdaysMask } from './recurrence';
import { tombstoneTask, validateTaskInput, writeTask, type TaskInput, type TaskRow } from './taskStorage';
import { moveTaskNotes } from './taskNotes';
import type { ReminderOffset } from './reminderTime';

export interface SeriesRow {
  id: string; root_id: string; owner_id: string; subject_id: string | null;
  title: string; description: string; color_id: ColorId; due_time: string | null; reminder_minutes: ReminderOffset;
  frequency: RecurrenceFrequency; weekdays_mask: number; start_date: string; end_date: string | null;
  anchor_date: string; missed_policy: MissedPolicy; updated_at: string; deleted_at: string | null; sync_version: number;
}

interface PauseRow {
  subject_id: string; started_at: string; ended_at: string | null; updated_at: string;
}

export function ruleFromSeries(row: SeriesRow): RecurrenceRule {
  return {
    frequency: row.frequency, weekdays: weekdaysFromMask(row.weekdays_mask), startDate: row.start_date,
    endDate: row.end_date, anchorDate: row.anchor_date, missedPolicy: row.missed_policy,
  };
}

export async function occurrenceId(rootId: string, date: string): Promise<string> {
  // A deterministic custom UUID (version 8). Devices generating the same date
  // independently must address the same row, including after visitor migration.
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, `${rootId}:${date}`);
  const variant = ((parseInt(hash[16], 16) & 3) | 8).toString(16);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function inPause(date: string, subjectId: string | null, pauses: PauseRow[]): boolean {
  return subjectId !== null && pauses.some((pause) => pause.subject_id === subjectId &&
    date > localDateKey(new Date(pause.started_at)) &&
    (pause.ended_at === null || date < localDateKey(new Date(pause.ended_at))));
}

async function materialize(db: SQLiteDatabase, ownerId: string, through: string, today: string): Promise<void> {
  const series = await db.getAllAsync<SeriesRow>(
    'SELECT * FROM task_series WHERE owner_id=? ORDER BY start_date, updated_at, id', ownerId,
  );
  if (series.length === 0) return;
  const pauses = await db.getAllAsync<PauseRow>(
    'SELECT * FROM subject_pauses WHERE owner_id=? AND deleted_at IS NULL', ownerId,
  );
  const subjects = await db.getAllAsync<{ id: string; archived_at: string | null; updated_at: string; deleted_at: string | null }>(
    'SELECT id, archived_at, updated_at, deleted_at FROM subjects WHERE owner_id=?', ownerId,
  );
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
  // A fallback also covers a partially downloaded sync batch (subject before pause).
  for (const subject of subjects) {
    if (subject.archived_at && !pauses.some((pause) => pause.subject_id === subject.id && !pause.ended_at)) {
      pauses.push({ subject_id: subject.id, started_at: subject.archived_at, ended_at: null, updated_at: subject.updated_at });
    }
  }
  const existing = await db.getAllAsync<TaskRow>('SELECT * FROM tasks WHERE owner_id=? AND series_id IS NOT NULL', ownerId);
  const byDate = new Map(existing.map((row) => [`${row.recurrence_root_id}:${row.occurrence_date}`, row]));
  const desired = new Map<string, { series: SeriesRow; date: string }>();
  for (const row of series) {
    if (row.deleted_at || (row.end_date && row.end_date < row.start_date)) continue;
    if (row.subject_id && subjectsById.get(row.subject_id)?.deleted_at) continue;
    for (const date of occurrenceDates(ruleFromSeries(row), through)) {
      if (!inPause(date, row.subject_id, pauses)) desired.set(`${row.root_id}:${date}`, { series: row, date });
    }
  }
  for (const [key, { series: row, date }] of desired) {
    const old = byDate.get(key);
    // Explicit edits/deletions and completed/past occurrences are historical facts.
    if (old && (old.is_override || old.completed || (!old.deleted_at && old.due_date && old.due_date < today))) continue;
    if (old && !old.deleted_at && old.series_id === row.id && old.title === row.title &&
        old.description === row.description && old.subject_id === row.subject_id &&
        old.due_date === date && old.due_time === row.due_time && old.color_id === row.color_id &&
        old.missed_policy === row.missed_policy && old.reminder_minutes === row.reminder_minutes) continue;
    const resumedAt = old?.deleted_at ? pauses.filter((pause) => pause.subject_id === row.subject_id && pause.ended_at &&
      date >= localDateKey(new Date(pause.ended_at))).map((pause) => pause.updated_at).sort().at(-1) : null;
    const generatedAt = resumedAt && resumedAt > row.updated_at ? resumedAt : row.updated_at;
    await writeTask(db, ownerId, {
      id: old?.id ?? await occurrenceId(row.root_id, date), subjectId: row.subject_id,
      title: row.title, description: row.description, dueDate: date, dueTime: row.due_time,
      colorId: row.color_id, completed: false, reminderMinutes: row.reminder_minutes,
    }, {
      seriesId: row.id, rootId: row.root_id, occurrenceDate: date, isOverride: false,
      missedPolicy: row.missed_policy, updatedAt: generatedAt,
    });
  }
  for (const row of existing) {
    if (!row.occurrence_date || (row.occurrence_date < today && !inPause(row.occurrence_date, row.subject_id, pauses)) || row.occurrence_date > through ||
        row.deleted_at || row.is_override || row.completed || desired.has(`${row.recurrence_root_id}:${row.occurrence_date}`)) continue;
    const controls = [
      ...series.filter((item) => item.root_id === row.recurrence_root_id).map((item) => item.updated_at),
      ...pauses.filter((item) => item.subject_id === row.subject_id).map((item) => item.updated_at),
    ];
    const controlTime = controls.sort().at(-1) ?? row.updated_at;
    await tombstoneTask(db, row, new Date(Math.max(Date.parse(controlTime), Date.parse(row.updated_at) + 1)).toISOString());
  }
}

export async function refreshRecurringTasks(
  db: SQLiteDatabase, ownerId: string, through = shiftDateKey(localDateKey(), 30), now = new Date(),
): Promise<void> {
  if (!ownerId) return;
  const today = localDateKey(now);
  await localTransaction(db, () => materialize(db, ownerId, through > today ? through : today, today));
}

async function insertSeries(
  db: SQLiteDatabase, ownerId: string, input: TaskInput, rule: RecurrenceRule, rootId?: string,
  previousSubjectId?: string | null,
): Promise<string> {
  validateRecurrence(rule);
  await validateTaskInput(db, ownerId, input, previousSubjectId);
  const id = randomUUID();
  const latest = rootId ? await db.getFirstAsync<{ updated_at: string | null }>(
    `SELECT MAX(updated_at) AS updated_at FROM (
       SELECT updated_at FROM task_series WHERE owner_id=? AND root_id=?
       UNION ALL SELECT updated_at FROM tasks WHERE owner_id=? AND recurrence_root_id=?
     )`, ownerId, rootId, ownerId, rootId,
  ) : null;
  const updatedAt = nextUpdatedAt(latest?.updated_at);
  await db.runAsync(
    `INSERT INTO task_series (id, root_id, owner_id, subject_id, title, description, color_id, due_time,
      frequency, weekdays_mask, start_date, end_date, anchor_date, missed_policy, updated_at, reminder_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, rootId ?? id, ownerId, input.subjectId, input.title.trim(), input.description.trim(), input.colorId,
    input.dueTime || null, rule.frequency, weekdaysMask(rule.weekdays), rule.startDate, rule.endDate,
    rule.anchorDate, rule.missedPolicy, updatedAt, input.reminderMinutes ?? null,
  );
  await queueSync(db, 'task_series', id, ownerId, 1);
  return id;
}

export async function saveRecurringTask(
  db: SQLiteDatabase, ownerId: string, input: TaskInput, rule: RecurrenceRule,
  scope: 'only' | 'following' = 'following',
): Promise<void> {
  await localTransaction(db, async () => {
    let createdSeriesId: string | null = null;
    const old = input.id ? await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.id, ownerId) : null;
    if (input.id && !old) throw new Error('Esta atividade não está mais disponível. Atualize a lista.');
    if ((!old?.series_id || scope === 'following') && input.dueDate !== rule.startDate) {
      throw new Error('A data da atividade deve ser a data inicial da repetição.');
    }
    if (old?.series_id) {
      if (!old.occurrence_date || !old.recurrence_root_id) throw new Error('Ocorrência inválida.');
      if (scope === 'only') {
        if (!input.dueDate) throw new Error('Informe a data desta ocorrência.');
        await writeTask(db, ownerId, input, {
          seriesId: old.series_id, rootId: old.recurrence_root_id, occurrenceDate: old.occurrence_date,
          isOverride: true, missedPolicy: old.missed_policy,
        });
      } else {
        const today = localDateKey();
        if (old.occurrence_date < today || (old.due_date && old.due_date < today) || old.completed) {
          throw new Error('Para preservar o histórico, edite apenas esta ocorrência ou escolha uma ocorrência futura.');
        }
        if (rule.startDate < old.occurrence_date) throw new Error('A nova repetição deve começar nesta data ou depois dela.');
        await truncateFollowing(db, ownerId, old.recurrence_root_id, old.occurrence_date);
        await insertSeries(db, ownerId, input, rule, old.recurrence_root_id, old.subject_id);
        await db.runAsync('UPDATE tasks SET is_override=0 WHERE id=? AND owner_id=?', old.id, ownerId);
      }
    } else {
      if (old?.completed) throw new Error('Crie uma nova atividade recorrente para preservar esta conclusão.');
      createdSeriesId = await insertSeries(db, ownerId, input, rule, undefined, old?.subject_id);
      if (old) await tombstoneTask(db, old);
    }
    const horizon = shiftDateKey(rule.startDate > localDateKey() ? rule.startDate : localDateKey(), 31);
    await materialize(db, ownerId, horizon, localDateKey());
    if (createdSeriesId) {
      const first = await db.getFirstAsync<TaskRow>(
        'SELECT * FROM tasks WHERE series_id=? AND owner_id=? AND deleted_at IS NULL ORDER BY occurrence_date LIMIT 1', createdSeriesId, ownerId,
      );
      if (!first) throw new Error('A repetição não tem ocorrências no período escolhido. Confira as datas e os dias da semana.');
      if (old) await moveTaskNotes(db, ownerId, old.id, first.id);
    }
    if (old?.series_id && scope === 'following') {
      // The selected occurrence is an explicit user edit, even when its new rule
      // cancels that date. Other future exceptions remain independent.
      const selected = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=?', old.id, ownerId);
      if (selected) {
        const updatedAt = nextUpdatedAt(selected.updated_at);
        await db.runAsync('UPDATE tasks SET is_override=1, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
          updatedAt, selected.sync_version + 1, selected.id, ownerId);
        await queueSync(db, 'tasks', selected.id, ownerId, selected.sync_version + 1);
      }
    }
  });
}

async function truncateFollowing(db: SQLiteDatabase, ownerId: string, rootId: string, from: string): Promise<void> {
  const rows = await db.getAllAsync<SeriesRow>(
    'SELECT * FROM task_series WHERE owner_id=? AND root_id=? AND deleted_at IS NULL AND (end_date IS NULL OR end_date>=?)',
    ownerId, rootId, from,
  );
  for (const row of rows) {
    const updatedAt = nextUpdatedAt(row.updated_at);
    await db.runAsync('UPDATE task_series SET end_date=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      shiftDateKey(from, -1), updatedAt, row.sync_version + 1, row.id, ownerId);
    await queueSync(db, 'task_series', row.id, ownerId, row.sync_version + 1);
  }
}

export async function stopRecurringTask(
  db: SQLiteDatabase, ownerId: string, taskId: string, scope: 'only' | 'following',
): Promise<void> {
  await localTransaction(db, async () => {
    const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', taskId, ownerId);
    if (!row?.series_id || !row.recurrence_root_id || !row.occurrence_date) throw new Error('Ocorrência não encontrada.');
    if (scope === 'only') await tombstoneTask(db, row, nextUpdatedAt(row.updated_at), 1);
    else {
      const from = row.occurrence_date < localDateKey() ? localDateKey() : row.occurrence_date;
      await truncateFollowing(db, ownerId, row.recurrence_root_id, from);
      // Explicit future edits remain history, but pending occurrences are cancelled by an explicit stop.
      const upcoming = await db.getAllAsync<TaskRow>(
        'SELECT * FROM tasks WHERE owner_id=? AND recurrence_root_id=? AND occurrence_date>=? AND completed=0 AND deleted_at IS NULL',
        ownerId, row.recurrence_root_id, from,
      );
      for (const item of upcoming) await tombstoneTask(db, item, nextUpdatedAt(item.updated_at), 1);
    }
  });
}
