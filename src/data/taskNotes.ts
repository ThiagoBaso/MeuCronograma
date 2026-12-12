import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { TaskNote, RoutineTaskNote } from '@/types/domain';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { nextUpdatedAt } from './time';
import type { TaskRow } from './taskStorage';

interface NoteRow {
  id: string; owner_id: string; task_id: string; text: string; created_at: string;
  updated_at: string; deleted_at: string | null; sync_version: number;
}

function noteFromRow(row: NoteRow): TaskNote {
  return { id: row.id, taskId: row.task_id, text: row.text, createdAt: row.created_at, updatedAt: row.updated_at };
}

async function pinOccurrence(db: SQLiteDatabase, ownerId: string, task: TaskRow): Promise<void> {
  if (!task.series_id || task.is_override) return;
  const version = task.sync_version + 1;
  await db.runAsync('UPDATE tasks SET is_override=1, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
    nextUpdatedAt(task.updated_at), version, task.id, ownerId);
  await queueSync(db, 'tasks', task.id, ownerId, version);
}

export async function listTaskNotes(db: SQLiteDatabase, ownerId: string, taskId: string): Promise<TaskNote[]> {
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT task_notes.* FROM task_notes JOIN tasks
     ON tasks.id=task_notes.task_id AND tasks.owner_id=task_notes.owner_id
     WHERE task_notes.owner_id=? AND task_notes.task_id=? AND task_notes.deleted_at IS NULL
     ORDER BY task_notes.created_at DESC, task_notes.id DESC`, ownerId, taskId,
  );
  return rows.map(noteFromRow);
}

export async function listRoutineNotes(db: SQLiteDatabase, ownerId: string, rootId: string): Promise<RoutineTaskNote[]> {
  const rows = await db.getAllAsync<NoteRow & {
    task_title: string; due_date: string | null; occurrence_date: string | null; task_deleted_at: string | null;
  }>(
    `SELECT task_notes.*, tasks.title AS task_title, tasks.due_date, tasks.occurrence_date,
       tasks.deleted_at AS task_deleted_at
     FROM task_notes JOIN tasks ON tasks.id=task_notes.task_id AND tasks.owner_id=task_notes.owner_id
     WHERE task_notes.owner_id=? AND tasks.recurrence_root_id=? AND task_notes.deleted_at IS NULL
     ORDER BY task_notes.created_at DESC, task_notes.id DESC`, ownerId, rootId,
  );
  return rows.map((row) => ({
    ...noteFromRow(row), taskTitle: row.task_title, dueDate: row.due_date,
    occurrenceDate: row.occurrence_date, taskCancelled: row.task_deleted_at !== null,
  }));
}

export async function saveTaskNote(
  db: SQLiteDatabase, ownerId: string, input: { id?: string; taskId: string; text: string },
): Promise<string> {
  return localTransaction(db, async () => {
    const text = input.text.trim();
    if (!text) throw new Error('Escreva uma anotação antes de salvar.');
    const task = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=?', input.taskId, ownerId);
    if (!task || task.deleted_at) throw new Error('Esta atividade não está disponível para novas anotações.');
    const old = input.id ? await db.getFirstAsync<NoteRow>(
      'SELECT * FROM task_notes WHERE id=? AND owner_id=? AND task_id=? AND deleted_at IS NULL', input.id, ownerId, input.taskId,
    ) : null;
    if (input.id && !old) throw new Error('Esta anotação não está mais disponível. Atualize a lista.');
    const id = old?.id ?? randomUUID();
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = (old?.sync_version ?? 0) + 1;
    await db.runAsync(
      `INSERT INTO task_notes (id, owner_id, task_id, text, created_at, updated_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET text=excluded.text, updated_at=excluded.updated_at,
         sync_version=excluded.sync_version
       WHERE task_notes.owner_id=excluded.owner_id AND task_notes.task_id=excluded.task_id`,
      id, ownerId, input.taskId, text, old?.created_at ?? updatedAt, updatedAt, version,
    );
    await queueSync(db, 'task_notes', id, ownerId, version);
    // A note makes this a deliberately recorded occurrence. Protect it from
    // automatic regeneration/cancellation without altering its completion state.
    await pinOccurrence(db, ownerId, task);
    return id;
  });
}

// Internal migration used when a standalone activity becomes a routine. The
// caller owns the transaction; notes move once, without copying to every date.
export async function moveTaskNotes(db: SQLiteDatabase, ownerId: string, fromId: string, toId: string): Promise<void> {
  const target = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', toId, ownerId);
  if (!target) throw new Error('A ocorrência de destino não está disponível.');
  const notes = await db.getAllAsync<NoteRow>('SELECT * FROM task_notes WHERE task_id=? AND owner_id=?', fromId, ownerId);
  for (const note of notes) {
    await db.runAsync('UPDATE task_notes SET task_id=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      toId, nextUpdatedAt(note.updated_at), note.sync_version + 1, note.id, ownerId);
    await queueSync(db, 'task_notes', note.id, ownerId, note.sync_version + 1);
  }
  if (notes.length > 0) await pinOccurrence(db, ownerId, target);
}

export async function deleteTaskNote(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const old = await db.getFirstAsync<NoteRow>(
      'SELECT * FROM task_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!old) return;
    const updatedAt = nextUpdatedAt(old.updated_at);
    await db.runAsync('UPDATE task_notes SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      updatedAt, updatedAt, old.sync_version + 1, id, ownerId);
    await queueSync(db, 'task_notes', id, ownerId, old.sync_version + 1);
  });
}
