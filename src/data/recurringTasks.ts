import type { SQLiteDatabase } from 'expo-sqlite';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import type { ColorId, MissedPolicy, RecurrenceFrequency, RecurrenceRule } from '@/types/domain';
import { isCustomColor, storedColor } from '@/types/domain';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { localDateKey, nextUpdatedAt } from './time';
import { isDateKey, occurrenceDates, occursOn, shiftDateKey, validateRecurrence, weekdaysFromMask, weekdaysMask } from './recurrence';
import { tombstoneTask, validateTaskInput, writeTask, type TaskInput, type TaskRow } from './taskStorage';
import { moveTaskNotes } from './taskNotes';
import type { ReminderOffset } from './reminderTime';

export interface SeriesRow {
  id: string; root_id: string; owner_id: string; subject_id: string | null;
  title: string; description: string; color_id: ColorId; due_time: string | null; reminder_minutes: ReminderOffset;
  custom_color?: string | null;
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

async function materialize(db: SQLiteDatabase, ownerId: string, through: string, today: string, rootId?: string, backfill = !rootId): Promise<void> {
  const series = await db.getAllAsync<SeriesRow>(
    'SELECT * FROM task_series WHERE owner_id=? AND (? IS NULL OR root_id=?) ORDER BY start_date, updated_at, id', ownerId, rootId ?? null, rootId ?? null,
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
  const existing = await db.getAllAsync<TaskRow>(
    'SELECT * FROM tasks WHERE owner_id=? AND series_id IS NOT NULL AND (? IS NULL OR recurrence_root_id=?)', ownerId, rootId ?? null, rootId ?? null,
  );
  const byDate = new Map(existing.map((row) => [`${row.recurrence_root_id}:${row.occurrence_date}`, row]));
  const desired = new Map<string, { series: SeriesRow; date: string }>();
  for (const row of series) {
    if (row.deleted_at || (row.end_date && (row.end_date < row.start_date || (!backfill && row.end_date < today)))) continue;
    if (row.subject_id && subjectsById.get(row.subject_id)?.deleted_at) continue;
    const rule = ruleFromSeries(row);
    const dates = occurrenceDates(!backfill && rule.startDate < today ? { ...rule, startDate: today } : rule, through);
    if (rootId) for (const saved of existing) {
      const date = saved.occurrence_date;
      if (date && date > through && occursOn(rule, date)) dates.push(date);
    }
    for (const date of dates) {
      if (!inPause(date, row.subject_id, pauses)) desired.set(`${row.root_id}:${date}`, { series: row, date });
    }
  }
  for (const [key, { series: row, date }] of desired) {
    const old = byDate.get(key);
    // Explicit edits/deletions and completed/past occurrences are historical facts.
    if (old && (old.is_override || old.completed || (!old.deleted_at && old.due_date && old.due_date < today))) continue;
    if (old && matchesRoutine(old, row, date)) continue;
    const resumedAt = old?.deleted_at ? pauses.filter((pause) => pause.subject_id === row.subject_id && pause.ended_at &&
      date >= localDateKey(new Date(pause.ended_at))).map((pause) => pause.updated_at).sort().at(-1) : null;
    const generatedAt = resumedAt && resumedAt > row.updated_at ? resumedAt : row.updated_at;
    await writeTask(db, ownerId, {
      id: old?.id ?? await occurrenceId(row.root_id, date), subjectId: row.subject_id,
      title: row.title, description: row.description, dueDate: date, dueTime: row.due_time,
      colorId: isCustomColor(row.custom_color) ? row.custom_color : row.color_id, completed: false, reminderMinutes: row.reminder_minutes,
    }, {
      seriesId: row.id, rootId: row.root_id, occurrenceDate: date, isOverride: false,
      missedPolicy: row.missed_policy, updatedAt: generatedAt,
    });
  }
  for (const row of existing) {
    if (!row.occurrence_date || (!backfill && row.occurrence_date < today) || (row.occurrence_date < today && !inPause(row.occurrence_date, row.subject_id, pauses)) || (!rootId && row.occurrence_date > through) ||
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

function routineInput(row: SeriesRow, date: string): TaskInput {
  return { title: row.title, description: row.description, subjectId: row.subject_id, colorId: isCustomColor(row.custom_color) ? row.custom_color : row.color_id,
    dueDate: date, dueTime: row.due_time, reminderMinutes: row.reminder_minutes };
}

function matchesRoutine(task: TaskRow, row: SeriesRow, date: string) {
  return !task.deleted_at && task.series_id === row.id && task.title === row.title && task.description === row.description
    && task.subject_id === row.subject_id && task.due_date === date && task.due_time === row.due_time && task.color_id === row.color_id
    && (task.custom_color ?? null) === (row.custom_color ?? null)
    && task.missed_policy === row.missed_policy && task.reminder_minutes === row.reminder_minutes;
}

async function editableSeries(db: SQLiteDatabase, ownerId: string, rootId: string, today: string): Promise<SeriesRow[]> {
  return db.getAllAsync<SeriesRow>(
    `SELECT * FROM task_series WHERE owner_id=? AND root_id=? AND deleted_at IS NULL
     AND (end_date IS NULL OR (end_date>=? AND end_date>=start_date)) ORDER BY start_date,updated_at,id`, ownerId, rootId, today,
  );
}

export async function getRoutineForEdit(db: SQLiteDatabase, ownerId: string, rootId: string, today = localDateKey()) {
  const series = await editableSeries(db, ownerId, rootId, today);
  const base = series.findLast((row) => row.start_date <= today) ?? series[0];
  if (!base) throw new Error('Esta rotina não tem uma programação futura para editar.');
  const date = base.start_date > today ? base.start_date : today;
  return { rootId, seriesId: base.id, updatedAt: base.updated_at, input: routineInput(base, date), rule: ruleFromSeries(base) };
}

export async function updateRoutine(
  db: SQLiteDatabase, ownerId: string, original: Awaited<ReturnType<typeof getRoutineForEdit>>, input: TaskInput, rule: RecurrenceRule,
) {
  await localTransaction(db, async () => {
    const today = localDateKey();
    const series = await editableSeries(db, ownerId, original.rootId, today);
    const base = series.findLast((row) => row.start_date <= today) ?? series[0];
    if (!base || base.id !== original.seriesId || base.updated_at !== original.updatedAt) {
      throw new Error('A rotina mudou enquanto você editava. Feche e abra a edição novamente.');
    }
    const startDate = base.start_date > today ? base.start_date : today;
    const sameFrequency = rule.frequency === base.frequency;
    const weekdaysChanged = rule.frequency === 'weekly' && weekdaysMask(rule.weekdays) !== base.weekdays_mask;
    const calendarChanged = !sameFrequency || weekdaysChanged || rule.endDate !== base.end_date;
    const newRule = { ...rule, startDate, anchorDate: sameFrequency ? base.anchor_date : startDate };
    validateRecurrence(newRule);
    await validateTaskInput(db, ownerId, { ...input, dueDate: startDate }, base.subject_id);

    if (calendarChanged) {
      await truncateFollowing(db, ownerId, original.rootId, startDate);
      await insertSeries(db, ownerId, { ...input, dueDate: startDate }, newRule, original.rootId, base.subject_id);
    } else {
      const baseValues = routineInput(base, startDate);
      for (const row of series) {
        const from = row.start_date > today ? row.start_date : today;
        const values = routineInput(row, from);
        // Apply only the edited fields so scheduled changes in other segments still take effect.
        const next = {
          ...values,
          title: input.title !== baseValues.title ? input.title : values.title,
          description: input.description !== baseValues.description ? input.description : values.description,
          subjectId: input.subjectId !== baseValues.subjectId ? input.subjectId : values.subjectId,
          colorId: input.colorId !== baseValues.colorId ? input.colorId : values.colorId,
          dueTime: input.dueTime !== baseValues.dueTime ? input.dueTime : values.dueTime,
          reminderMinutes: input.reminderMinutes !== baseValues.reminderMinutes ? input.reminderMinutes : values.reminderMinutes,
        };
        const missedPolicy = rule.missedPolicy !== base.missed_policy ? rule.missedPolicy : row.missed_policy;
        if (Object.keys(next).every((key) => next[key as keyof typeof next] === values[key as keyof typeof next]) && missedPolicy === row.missed_policy) continue;
        const version = row.sync_version + 1;
        const updatedAt = nextUpdatedAt(row.updated_at);
        if (row.start_date < today) {
          await db.runAsync('UPDATE task_series SET end_date=?, updated_at=?, sync_version=? WHERE owner_id=? AND id=?',
            shiftDateKey(today, -1), updatedAt, version, ownerId, row.id);
          await queueSync(db, 'task_series', row.id, ownerId, version);
          await insertSeries(db, ownerId, next, { ...ruleFromSeries(row), startDate: today, missedPolicy }, original.rootId, row.subject_id);
        } else {
          await validateTaskInput(db, ownerId, next, row.subject_id);
          const [colorId, customColor] = storedColor(next.colorId, 'red');
          await db.runAsync(`UPDATE task_series SET title=?, description=?, subject_id=?, color_id=?, custom_color=?, due_time=?, reminder_minutes=?,
            missed_policy=?, updated_at=?, sync_version=? WHERE owner_id=? AND id=?`, next.title.trim(), next.description.trim(),
          next.subjectId, colorId, customColor, next.dueTime ?? null, next.reminderMinutes ?? null, missedPolicy, updatedAt, version, ownerId, row.id);
          await queueSync(db, 'task_series', row.id, ownerId, version);
        }
      }
    }
    const through = shiftDateKey(startDate > today ? startDate : today, 30);
    await materialize(db, ownerId, through, today, original.rootId);
  });
}

export type RoutineOccurrencePreview = { occurrenceDate: string; date: string; time: string | null; title: string; taskId: string | null };

async function readRoutineDates(db: SQLiteDatabase, ownerId: string, rootId: string, from: string, through: string) {
  if (!isDateKey(from) || !isDateKey(through) || through < from || through > shiftDateKey(from, 29)) {
    throw new Error('Escolha um período de até 30 dias.');
  }
  const [series, saved, pauses] = await Promise.all([
    db.getAllAsync<SeriesRow>(`SELECT s.* FROM task_series s LEFT JOIN subjects d ON d.id=s.subject_id AND d.owner_id=s.owner_id
      WHERE s.owner_id=? AND s.root_id=? AND s.deleted_at IS NULL AND d.deleted_at IS NULL AND d.archived_at IS NULL
      AND s.start_date<=? AND (s.end_date IS NULL OR s.end_date>=?) ORDER BY s.start_date,s.updated_at,s.id`, ownerId, rootId, through, from),
    db.getAllAsync<TaskRow & { subject_deleted_at: string | null }>(`SELECT t.*,d.deleted_at AS subject_deleted_at FROM tasks t LEFT JOIN subjects d ON d.id=t.subject_id AND d.owner_id=t.owner_id
      WHERE t.owner_id=? AND t.recurrence_root_id=? AND (t.occurrence_date BETWEEN ? AND ? OR t.due_date BETWEEN ? AND ?)
      `, ownerId, rootId, from, through, from, through),
    db.getAllAsync<PauseRow>('SELECT * FROM subject_pauses WHERE owner_id=? AND deleted_at IS NULL', ownerId),
  ]);
  const byDate = new Map(saved.map((task) => [task.occurrence_date, task]));
  const rows = new Map<string, RoutineOccurrencePreview>();
  const source = new Map<string, SeriesRow>();
  for (const row of series) {
    const rule = ruleFromSeries(row);
    for (let date = from; date <= through; date = shiftDateKey(date, 1)) {
      if (!occursOn(rule, date) || inPause(date, row.subject_id, pauses)) continue;
      const existing = byDate.get(date);
      if (existing && (existing.is_override || existing.completed)) continue;
      const taskId = existing && !existing.deleted_at && !existing.subject_deleted_at ? existing.id : null;
      rows.set(date, { occurrenceDate: date, date, time: row.due_time, title: row.title, taskId });
      source.set(date, row);
    }
  }
  for (const task of saved) {
    if (!task.is_override || task.deleted_at || task.subject_deleted_at || task.completed || !task.occurrence_date || !task.due_date || task.due_date < from || task.due_date > through) continue;
    rows.set(task.occurrence_date, { occurrenceDate: task.occurrence_date, date: task.due_date, time: task.due_time, title: task.title, taskId: task.id });
  }
  return { rows, source, byDate };
}

export async function listRoutineDates(db: SQLiteDatabase, ownerId: string, rootId: string, from: string, through: string) {
  const [{ rows }, later] = await Promise.all([
    readRoutineDates(db, ownerId, rootId, from, through),
    db.getFirstAsync<{ found: number }>(`SELECT 1 AS found FROM task_series s LEFT JOIN subjects d ON d.id=s.subject_id AND d.owner_id=s.owner_id
      WHERE s.owner_id=? AND s.root_id=? AND s.deleted_at IS NULL AND d.deleted_at IS NULL AND d.archived_at IS NULL
      AND (s.end_date IS NULL OR (s.end_date>? AND s.end_date>=s.start_date))
      UNION ALL SELECT 1 FROM tasks t LEFT JOIN subjects d ON d.id=t.subject_id AND d.owner_id=t.owner_id
      WHERE t.owner_id=? AND t.recurrence_root_id=? AND t.deleted_at IS NULL AND d.deleted_at IS NULL
      AND t.is_override=1 AND t.completed=0 AND t.due_date>? LIMIT 1`, ownerId, rootId, through, ownerId, rootId, through),
  ]);
  const occurrences = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.occurrenceDate.localeCompare(b.occurrenceDate));
  return { occurrences, hasLaterDates: Boolean(later) };
}

export async function openRoutineDate(db: SQLiteDatabase, ownerId: string, rootId: string, date: string, occurrenceDate: string) {
  return localTransaction(db, async () => {
    const { rows, source, byDate } = await readRoutineDates(db, ownerId, rootId, date, date);
    const preview = rows.get(occurrenceDate);
    if (!preview) return null;
    const existing = byDate.get(occurrenceDate);
    const series = source.get(occurrenceDate);
    if (preview.taskId && (!series || (existing && matchesRoutine(existing, series, occurrenceDate)))) {
      return { id: preview.taskId, changed: false };
    }
    if (!series) return null;
    const id = existing?.id ?? await occurrenceId(rootId, occurrenceDate);
    await writeTask(db, ownerId, { ...routineInput(series, occurrenceDate), id, completed: false }, {
      seriesId: series.id, rootId, occurrenceDate, isOverride: false, missedPolicy: series.missed_policy, updatedAt: series.updated_at,
    });
    return { id, changed: true };
  });
}

async function insertSeries(
  db: SQLiteDatabase, ownerId: string, input: TaskInput, rule: RecurrenceRule, rootId?: string,
  previousSubjectId?: string | null,
): Promise<string> {
  validateRecurrence(rule);
  await validateTaskInput(db, ownerId, input, previousSubjectId);
  const id = randomUUID();
  const [colorId, customColor] = storedColor(input.colorId, 'red');
  const latest = rootId ? await db.getFirstAsync<{ updated_at: string | null }>(
    `SELECT MAX(updated_at) AS updated_at FROM (
       SELECT updated_at FROM task_series WHERE owner_id=? AND root_id=?
       UNION ALL SELECT updated_at FROM tasks WHERE owner_id=? AND recurrence_root_id=?
     )`, ownerId, rootId, ownerId, rootId,
  ) : null;
  const updatedAt = nextUpdatedAt(latest?.updated_at);
  await db.runAsync(
    `INSERT INTO task_series (id, root_id, owner_id, subject_id, title, description, color_id, custom_color, due_time,
      frequency, weekdays_mask, start_date, end_date, anchor_date, missed_policy, updated_at, reminder_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, rootId ?? id, ownerId, input.subjectId, input.title.trim(), input.description.trim(), colorId, customColor,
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
        return;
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
    const today = localDateKey();
    const horizon = shiftDateKey(createdSeriesId && rule.startDate > today ? rule.startDate : today, 31);
    await materialize(db, ownerId, horizon, today, createdSeriesId ?? old?.recurrence_root_id ?? undefined, Boolean(createdSeriesId));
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
