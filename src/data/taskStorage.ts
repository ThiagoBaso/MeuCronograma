import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { ColorId, MissedPolicy } from '@/types/domain';
import { storedColor } from '@/types/domain';
import { queueSync } from './database';
import { isDateKey } from './recurrence';
import { nextUpdatedAt } from './time';
import type { ReminderOffset } from './reminderTime';

export interface TaskRow {
  id: string; owner_id: string; subject_id: string | null; title: string; description: string;
  due_date: string | null; due_time: string | null; color_id: ColorId; completed: number;
  custom_color?: string | null;
  completed_at: string | null; series_id: string | null; recurrence_root_id: string | null;
  occurrence_date: string | null; is_override: number; missed_policy: MissedPolicy;
  updated_at: string; deleted_at: string | null; sync_version: number; reminder_minutes: ReminderOffset;
}

export interface TaskInput {
  id?: string; subjectId: string | null; title: string; description: string; dueDate: string | null;
  dueTime?: string | null; colorId: ColorId; completed?: boolean; reminderMinutes?: ReminderOffset;
}

export async function validateTaskInput(
  db: SQLiteDatabase, ownerId: string, input: TaskInput, oldSubjectId?: string | null, allowArchived = false,
): Promise<void> {
  if (!input.title.trim()) throw new Error('Informe o nome da atividade.');
  if (input.reminderMinutes != null && (!input.dueDate || !input.dueTime || ![0,5,10,15,30,60].includes(input.reminderMinutes))) {
    throw new Error('Para usar lembrete, informe uma data e um horário válidos.');
  }
  if (input.dueDate !== null && !isDateKey(input.dueDate)) throw new Error('Informe uma data válida.');
  if (input.subjectId) {
    const subject = await db.getFirstAsync<{ archived_at: string | null }>(
      'SELECT archived_at FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.subjectId, ownerId,
    );
    if (!subject || (subject.archived_at && !allowArchived && oldSubjectId !== input.subjectId)) {
      throw new Error('Escolha uma disciplina ativa ou a opção Sem disciplina.');
    }
  }
  if (input.dueTime && (!input.dueDate || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.dueTime))) {
    throw new Error('Informe uma data e um horário válido no formato HH:MM.');
  }
}

// Internal writer. Call inside localTransaction; it also supports deterministic
// snapshots generated from a series, whose timestamp must not beat a user edit.
export async function writeTask(
  db: SQLiteDatabase, ownerId: string, input: TaskInput,
  recurrence?: {
    seriesId: string; rootId: string; occurrenceDate: string; isOverride: boolean;
    missedPolicy: MissedPolicy; updatedAt?: string;
  },
): Promise<string> {
  const id = input.id ?? randomUUID();
  const [colorId, customColor] = storedColor(input.colorId, 'red');
  const old = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=?', id, ownerId);
  await validateTaskInput(db, ownerId, { ...input, reminderMinutes: input.reminderMinutes === undefined ? old?.reminder_minutes ?? null : input.reminderMinutes }, old?.subject_id, Boolean(recurrence && !recurrence.isOverride));
  const updatedAt = recurrence?.updatedAt ?? nextUpdatedAt(old?.updated_at);
  const version = (old?.sync_version ?? 0) + 1;
  const completed = input.completed ?? old?.completed === 1;
  const completedAt = completed ? (old?.completed === 1 ? old.completed_at : updatedAt) : null;
  await db.runAsync(
    `INSERT INTO tasks (id, owner_id, subject_id, title, description, due_date, due_time, color_id,
       completed, completed_at, series_id, recurrence_root_id, occurrence_date, is_override, missed_policy,
       updated_at, deleted_at, sync_version, reminder_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
     ON CONFLICT (id) DO UPDATE SET subject_id=excluded.subject_id, title=excluded.title,
       description=excluded.description, due_date=excluded.due_date, due_time=excluded.due_time,
       color_id=excluded.color_id, completed=excluded.completed, completed_at=excluded.completed_at,
       series_id=excluded.series_id, recurrence_root_id=excluded.recurrence_root_id,
       occurrence_date=excluded.occurrence_date, is_override=excluded.is_override,
       missed_policy=excluded.missed_policy, updated_at=excluded.updated_at, deleted_at=NULL,
       sync_version=excluded.sync_version, reminder_minutes=excluded.reminder_minutes WHERE tasks.owner_id=excluded.owner_id`,
    id, ownerId, input.subjectId, input.title.trim(), input.description.trim(), input.dueDate,
    input.dueTime || null, colorId, completed ? 1 : 0, completedAt,
    recurrence?.seriesId ?? null, recurrence?.rootId ?? null, recurrence?.occurrenceDate ?? null,
    recurrence?.isOverride ? 1 : 0, recurrence?.missedPolicy ?? 'carry', updatedAt, version, input.reminderMinutes === undefined ? old?.reminder_minutes ?? null : input.reminderMinutes,
  );
  if (customColor !== (old?.custom_color ?? null)) {
    await db.runAsync('UPDATE tasks SET custom_color=? WHERE id=? AND owner_id=?', customColor, id, ownerId);
  }
  await queueSync(db, 'tasks', id, ownerId, version);
  return id;
}

export async function tombstoneTask(
  db: SQLiteDatabase, row: TaskRow, updatedAt = nextUpdatedAt(row.updated_at), isOverride = row.is_override,
): Promise<void> {
  const version = row.sync_version + 1;
  await db.runAsync(
    'UPDATE tasks SET deleted_at=?, updated_at=?, sync_version=?, is_override=? WHERE id=? AND owner_id=?',
    updatedAt, updatedAt, version, isOverride, row.id, row.owner_id,
  );
  await queueSync(db, 'tasks', row.id, row.owner_id, version);
}
