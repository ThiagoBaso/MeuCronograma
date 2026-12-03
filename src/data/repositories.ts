import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { ColorId, ScheduleSlot, StudyTask, Subject, SubjectWithSchedule, TaskWithSubject } from '@/types/domain';
import { nextUpdatedAt } from './time';
import { queueSync } from './database';

type EntityTable = 'subjects' | 'schedule_slots' | 'tasks';

interface SubjectRow {
  id: string; owner_id: string; name: string; teacher: string | null; color_id: ColorId;
  updated_at: string; deleted_at: string | null; sync_version: number;
}
interface ScheduleRow {
  id: string; owner_id: string; subject_id: string; weekday: number; start_time: string;
  end_time: string; room: string | null; updated_at: string; deleted_at: string | null; sync_version: number;
}
interface TaskRow {
  id: string; owner_id: string; subject_id: string; title: string; description: string;
  due_date: string; color_id: ColorId; completed: number; updated_at: string;
  deleted_at: string | null; sync_version: number;
}

function subjectFromRow(row: SubjectRow): Subject {
  return { id: row.id, name: row.name, teacher: row.teacher, colorId: row.color_id, updatedAt: row.updated_at };
}

function scheduleFromRow(row: ScheduleRow): ScheduleSlot {
  return {
    id: row.id, subjectId: row.subject_id, weekday: row.weekday, startTime: row.start_time,
    endTime: row.end_time, room: row.room, updatedAt: row.updated_at,
  };
}

function taskFromRow(row: TaskRow): StudyTask {
  return {
    id: row.id, subjectId: row.subject_id, title: row.title, description: row.description,
    dueDate: row.due_date, colorId: row.color_id, completed: row.completed === 1,
    updatedAt: row.updated_at,
  };
}

async function enqueueChange(
  db: SQLiteDatabase,
  table: EntityTable,
  id: string,
  ownerId: string,
  previousVersion: number,
): Promise<number> {
  const version = previousVersion + 1;
  await queueSync(db, table, id, ownerId, version);
  return version;
}

export async function listSubjects(db: SQLiteDatabase, ownerId: string): Promise<SubjectWithSchedule[]> {
  const rows = await db.getAllAsync<SubjectRow>(
    'SELECT * FROM subjects WHERE owner_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE', ownerId,
  );
  const schedules = await db.getAllAsync<ScheduleRow>(
    'SELECT * FROM schedule_slots WHERE owner_id = ? AND deleted_at IS NULL ORDER BY weekday, start_time', ownerId,
  );
  const slotsBySubject = new Map<string, ScheduleSlot[]>();
  for (const row of schedules) {
    const values = slotsBySubject.get(row.subject_id) ?? [];
    values.push(scheduleFromRow(row));
    slotsBySubject.set(row.subject_id, values);
  }
  return rows.map((row) => ({ ...subjectFromRow(row), schedule: slotsBySubject.get(row.id) ?? [] }));
}

export async function saveSubject(
  db: SQLiteDatabase,
  ownerId: string,
  input: { id?: string; name: string; teacher?: string; colorId: ColorId },
): Promise<string> {
  const id = input.id ?? randomUUID();
  await db.withTransactionAsync(async () => {
    const old = await db.getFirstAsync<SubjectRow>('SELECT * FROM subjects WHERE id = ? AND owner_id = ?', id, ownerId);
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = await enqueueChange(db, 'subjects', id, ownerId, old?.sync_version ?? 0);
    await db.runAsync(
      `INSERT INTO subjects (id, owner_id, name, teacher, color_id, updated_at, deleted_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT (id) DO UPDATE SET name=excluded.name, teacher=excluded.teacher,
       color_id=excluded.color_id, updated_at=excluded.updated_at, deleted_at=NULL,
       sync_version=excluded.sync_version WHERE subjects.owner_id=excluded.owner_id`,
      id, ownerId, input.name.trim(), input.teacher?.trim() || null, input.colorId, updatedAt, version,
    );
  });
  return id;
}

export async function saveScheduleSlot(
  db: SQLiteDatabase,
  ownerId: string,
  input: { id?: string; subjectId: string; weekday: number; startTime: string; endTime: string; room?: string },
): Promise<string> {
  const id = input.id ?? randomUUID();
  await db.withTransactionAsync(async () => {
    const old = await db.getFirstAsync<ScheduleRow>(
      'SELECT * FROM schedule_slots WHERE id = ? AND owner_id = ?', id, ownerId,
    );
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = await enqueueChange(db, 'schedule_slots', id, ownerId, old?.sync_version ?? 0);
    await db.runAsync(
      `INSERT INTO schedule_slots
       (id, owner_id, subject_id, weekday, start_time, end_time, room, updated_at, deleted_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT (id) DO UPDATE SET subject_id=excluded.subject_id, weekday=excluded.weekday,
       start_time=excluded.start_time, end_time=excluded.end_time, room=excluded.room,
       updated_at=excluded.updated_at, deleted_at=NULL, sync_version=excluded.sync_version
       WHERE schedule_slots.owner_id=excluded.owner_id`,
      id, ownerId, input.subjectId, input.weekday, input.startTime, input.endTime,
      input.room?.trim() || null, updatedAt, version,
    );
  });
  return id;
}

export async function deleteScheduleSlot(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const old = await db.getFirstAsync<ScheduleRow>(
      'SELECT * FROM schedule_slots WHERE id = ? AND owner_id = ? AND deleted_at IS NULL', id, ownerId,
    );
    if (!old) return;
    const version = await enqueueChange(db, 'schedule_slots', id, ownerId, old.sync_version);
    const deletedAt = nextUpdatedAt(old.updated_at);
    await db.runAsync(
      'UPDATE schedule_slots SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      deletedAt, deletedAt, version, id, ownerId,
    );
  });
}

export async function deleteSubject(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const subject = await db.getFirstAsync<SubjectRow>(
      'SELECT * FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!subject) return;
    const slots = await db.getAllAsync<ScheduleRow>(
      'SELECT * FROM schedule_slots WHERE subject_id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    const tasks = await db.getAllAsync<TaskRow>(
      'SELECT * FROM tasks WHERE subject_id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    for (const row of slots) {
      const version = await enqueueChange(db, 'schedule_slots', row.id, ownerId, row.sync_version);
      const deletedAt = nextUpdatedAt(row.updated_at);
      await db.runAsync('UPDATE schedule_slots SET deleted_at=?, updated_at=?, sync_version=? WHERE id=?', deletedAt, deletedAt, version, row.id);
    }
    for (const row of tasks) {
      const version = await enqueueChange(db, 'tasks', row.id, ownerId, row.sync_version);
      const deletedAt = nextUpdatedAt(row.updated_at);
      await db.runAsync('UPDATE tasks SET deleted_at=?, updated_at=?, sync_version=? WHERE id=?', deletedAt, deletedAt, version, row.id);
    }
    const version = await enqueueChange(db, 'subjects', id, ownerId, subject.sync_version);
    const deletedAt = nextUpdatedAt(subject.updated_at);
    await db.runAsync('UPDATE subjects SET deleted_at=?, updated_at=?, sync_version=? WHERE id=?', deletedAt, deletedAt, version, id);
  });
}

export async function listTasks(
  db: SQLiteDatabase,
  ownerId: string,
  filter: 'pending' | 'completed' | 'all' = 'all',
): Promise<TaskWithSubject[]> {
  const rows = await db.getAllAsync<TaskRow & { subject_name: string; subject_color_id: ColorId }>(
    `SELECT tasks.*, subjects.name AS subject_name, subjects.color_id AS subject_color_id
     FROM tasks JOIN subjects ON subjects.id = tasks.subject_id
     WHERE tasks.owner_id=? AND tasks.deleted_at IS NULL AND subjects.deleted_at IS NULL
     ${filter === 'pending' ? 'AND tasks.completed=0' : filter === 'completed' ? 'AND tasks.completed=1' : ''}
     ORDER BY tasks.completed ASC, tasks.due_date ASC, tasks.updated_at DESC`, ownerId,
  );
  return rows.map((row) => ({
    ...taskFromRow(row), subjectName: row.subject_name, subjectColorId: row.subject_color_id,
  }));
}

export async function saveTask(
  db: SQLiteDatabase,
  ownerId: string,
  input: {
    id?: string; subjectId: string; title: string; description: string; dueDate: string;
    colorId: ColorId; completed?: boolean;
  },
): Promise<string> {
  const id = input.id ?? randomUUID();
  await db.withTransactionAsync(async () => {
    const old = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=?', id, ownerId);
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = await enqueueChange(db, 'tasks', id, ownerId, old?.sync_version ?? 0);
    await db.runAsync(
      `INSERT INTO tasks
       (id, owner_id, subject_id, title, description, due_date, color_id, completed, updated_at, deleted_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT (id) DO UPDATE SET subject_id=excluded.subject_id, title=excluded.title,
       description=excluded.description, due_date=excluded.due_date, color_id=excluded.color_id,
       completed=excluded.completed, updated_at=excluded.updated_at, deleted_at=NULL,
       sync_version=excluded.sync_version WHERE tasks.owner_id=excluded.owner_id`,
      id, ownerId, input.subjectId, input.title.trim(), input.description.trim(), input.dueDate,
      input.colorId, input.completed ? 1 : 0, updatedAt, version,
    );
  });
  return id;
}

export async function setTaskCompleted(db: SQLiteDatabase, ownerId: string, id: string, completed: boolean): Promise<void> {
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId);
    if (!row || (row.completed === 1) === completed) return;
    const updatedAt = nextUpdatedAt(row.updated_at);
    const version = await enqueueChange(db, 'tasks', id, ownerId, row.sync_version);
    await db.runAsync(
      'UPDATE tasks SET completed=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      completed ? 1 : 0, updatedAt, version, id, ownerId,
    );
  });
}

export async function deleteTask(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId);
    if (!row) return;
    const updatedAt = nextUpdatedAt(row.updated_at);
    const version = await enqueueChange(db, 'tasks', id, ownerId, row.sync_version);
    await db.runAsync(
      'UPDATE tasks SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      updatedAt, updatedAt, version, id, ownerId,
    );
  });
}

export async function listDaySchedule(
  db: SQLiteDatabase,
  ownerId: string,
  weekday: number,
): Promise<Array<ScheduleSlot & { subjectName: string; subjectColorId: ColorId; teacher: string | null }>> {
  const rows = await db.getAllAsync<ScheduleRow & { subject_name: string; subject_color_id: ColorId; teacher: string | null }>(
    `SELECT schedule_slots.*, subjects.name AS subject_name, subjects.color_id AS subject_color_id,
       subjects.teacher AS teacher
     FROM schedule_slots JOIN subjects ON subjects.id = schedule_slots.subject_id
     WHERE schedule_slots.owner_id=? AND schedule_slots.weekday=?
       AND schedule_slots.deleted_at IS NULL AND subjects.deleted_at IS NULL
     ORDER BY schedule_slots.start_time`, ownerId, weekday,
  );
  return rows.map((row) => ({
    ...scheduleFromRow(row), subjectName: row.subject_name, subjectColorId: row.subject_color_id,
    teacher: row.teacher,
  }));
}

export async function countPendingSync(db: SQLiteDatabase, ownerId: string): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id=?', ownerId,
  );
  return row?.count ?? 0;
}

export async function clearOwnerData(db: SQLiteDatabase, ownerId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM sync_queue WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM tasks WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM schedule_slots WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM subjects WHERE owner_id=?', ownerId);
  });
}
