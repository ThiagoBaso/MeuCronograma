import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { ColorId, ScheduleSlot, StudyTask, Subject, SubjectKind, SubjectWithSchedule, TaskWithSubject } from '@/types/domain';
import { isCustomColor, storedColor } from '@/types/domain';
import { nextUpdatedAt } from './time';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { taskStatus, weekdaysFromMask } from './recurrence';
import { refreshRecurringTasks } from './recurringTasks';
import { tombstoneTask, writeTask, type TaskInput, type TaskRow } from './taskStorage';
import { assertNoUnsyncedAttachments } from './noteAttachments';

type EntityTable = 'subjects' | 'schedule_slots' | 'tasks';

interface SubjectRow {
  id: string; owner_id: string; name: string; teacher: string | null; color_id: ColorId;
  custom_color?: string | null;
  updated_at: string; deleted_at: string | null; sync_version: number;
  kind: SubjectKind; archived_at: string | null;
}
interface ScheduleRow {
  id: string; owner_id: string; subject_id: string; weekday: number; start_time: string;
  end_time: string; room: string | null; updated_at: string; deleted_at: string | null; sync_version: number;
}
function subjectFromRow(row: SubjectRow): Subject {
  return {
    id: row.id, name: row.name, teacher: row.teacher, colorId: isCustomColor(row.custom_color) ? row.custom_color : row.color_id,
    kind: row.kind, archivedAt: row.archived_at, updatedAt: row.updated_at,
  };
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
    dueDate: row.due_date, dueTime: row.due_time, reminderMinutes: row.reminder_minutes, colorId: isCustomColor(row.custom_color) ? row.custom_color : row.color_id, completed: row.completed === 1,
    completedAt: row.completed_at, seriesId: row.series_id, recurrenceRootId: row.recurrence_root_id,
    occurrenceDate: row.occurrence_date, isOverride: row.is_override === 1, missedPolicy: row.missed_policy,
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

export async function listSubjects(
  db: SQLiteDatabase, ownerId: string, filter: 'active' | 'archived' | 'all' = 'active',
): Promise<SubjectWithSchedule[]> {
  const rows = await db.getAllAsync<SubjectRow>(
    `SELECT * FROM subjects WHERE owner_id = ? AND deleted_at IS NULL
     ${filter === 'all' ? '' : filter === 'archived' ? 'AND archived_at IS NOT NULL' : 'AND archived_at IS NULL'}
     ORDER BY name COLLATE NOCASE`, ownerId,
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
  input: { id?: string; name: string; teacher?: string; colorId: ColorId; kind?: SubjectKind },
): Promise<string> {
  return localTransaction(db, () => writeSubject(db, ownerId, input));
}

async function writeSubject(
  db: SQLiteDatabase, ownerId: string,
  input: { id?: string; name: string; teacher?: string; colorId: ColorId; kind?: SubjectKind },
): Promise<string> {
  const id = input.id ?? randomUUID();
  const [colorId, customColor] = storedColor(input.colorId, 'blue');
    const old = await db.getFirstAsync<SubjectRow>('SELECT * FROM subjects WHERE id = ? AND owner_id = ?', id, ownerId);
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = await enqueueChange(db, 'subjects', id, ownerId, old?.sync_version ?? 0);
    await db.runAsync(
      `INSERT INTO subjects (id, owner_id, name, teacher, color_id, kind, updated_at, deleted_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT (id) DO UPDATE SET name=excluded.name, teacher=excluded.teacher,
       color_id=excluded.color_id, kind=excluded.kind, updated_at=excluded.updated_at, deleted_at=NULL,
       sync_version=excluded.sync_version WHERE subjects.owner_id=excluded.owner_id`,
      id, ownerId, input.name.trim(), input.teacher?.trim() || null, colorId,
      input.kind ?? old?.kind ?? 'academic', updatedAt, version,
    );
    if (customColor !== (old?.custom_color ?? null)) {
      await db.runAsync('UPDATE subjects SET custom_color=? WHERE id=? AND owner_id=?', customColor, id, ownerId);
    }
  return id;
}

export async function getSubject(db: SQLiteDatabase, ownerId: string, id: string): Promise<SubjectWithSchedule | null> {
  const row = await db.getFirstAsync<SubjectRow>(
    'SELECT * FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
  );
  if (!row) return null;
  const schedule = await db.getAllAsync<ScheduleRow>(
    'SELECT * FROM schedule_slots WHERE subject_id=? AND owner_id=? AND deleted_at IS NULL ORDER BY weekday, start_time', id, ownerId,
  );
  return { ...subjectFromRow(row), schedule: schedule.map(scheduleFromRow) };
}

export async function saveScheduleSlot(
  db: SQLiteDatabase,
  ownerId: string,
  input: { id?: string; subjectId: string; weekday: number; startTime: string; endTime: string; room?: string },
): Promise<string> {
  return localTransaction(db, () => writeScheduleSlot(db, ownerId, input));
}

async function writeScheduleSlot(
  db: SQLiteDatabase, ownerId: string,
  input: { id?: string; subjectId: string; weekday: number; startTime: string; endTime: string; room?: string },
): Promise<string> {
  const id = input.id ?? randomUUID();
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
  return id;
}

export async function deleteScheduleSlot(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, () => removeScheduleSlot(db, ownerId, id));
}

async function removeScheduleSlot(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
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
}

export async function saveSubjectWithSchedule(
  db: SQLiteDatabase, ownerId: string,
  input: { id?: string; name: string; teacher?: string; colorId: ColorId; kind: SubjectKind },
  slots: { id?: string; weekday: number; startTime: string; endTime: string; room?: string }[],
  removedIds: string[],
): Promise<string> {
  return localTransaction(db, async () => {
    if (input.id) {
      const existing = await db.getFirstAsync<SubjectRow>(
        'SELECT * FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.id, ownerId,
      );
      if (!existing) throw new Error('Esta disciplina não está mais disponível. Atualize a lista e tente novamente.');
    }
    for (const slotId of [...slots.flatMap((slot) => slot.id ? [slot.id] : []), ...removedIds]) {
      const existing = await db.getFirstAsync<ScheduleRow>(
        'SELECT * FROM schedule_slots WHERE id=? AND owner_id=? AND subject_id=? AND deleted_at IS NULL', slotId, ownerId, input.id ?? '',
      );
      if (!existing) throw new Error('Um horário não está mais disponível. Atualize a disciplina e tente novamente.');
    }
    const id = await writeSubject(db, ownerId, input);
    for (const slot of slots) await writeScheduleSlot(db, ownerId, { ...slot, subjectId: id });
    for (const slotId of removedIds) {
      const old = await db.getFirstAsync<ScheduleRow>(
        'SELECT * FROM schedule_slots WHERE id=? AND owner_id=? AND subject_id=? AND deleted_at IS NULL', slotId, ownerId, id,
      );
      if (old) await removeScheduleSlot(db, ownerId, slotId);
    }
    return id;
  });
}

export async function setSubjectArchived(
  db: SQLiteDatabase, ownerId: string, id: string, archived: boolean,
): Promise<void> {
  await refreshRecurringTasks(db, ownerId);
  await localTransaction(db, async () => {
    const subject = await db.getFirstAsync<SubjectRow>(
      'SELECT * FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!subject) return;
    if (Boolean(subject.archived_at) === archived) return;
    const version = await enqueueChange(db, 'subjects', id, ownerId, subject.sync_version);
    const updatedAt = nextUpdatedAt(subject.updated_at);
    await db.runAsync(
      'UPDATE subjects SET archived_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      archived ? updatedAt : null, updatedAt, version, id, ownerId,
    );
    if (archived) {
      const pauseId = randomUUID();
      await db.runAsync(
        'INSERT INTO subject_pauses (id, owner_id, subject_id, started_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        pauseId, ownerId, id, updatedAt, updatedAt,
      );
      await queueSync(db, 'subject_pauses', pauseId, ownerId, 1);
    } else {
      const pauses = await db.getAllAsync<{ id: string; sync_version: number }>(
        'SELECT id, sync_version FROM subject_pauses WHERE owner_id=? AND subject_id=? AND ended_at IS NULL AND deleted_at IS NULL',
        ownerId, id,
      );
      for (const pause of pauses) {
        await db.runAsync('UPDATE subject_pauses SET ended_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
          updatedAt, updatedAt, pause.sync_version + 1, pause.id, ownerId);
        await queueSync(db, 'subject_pauses', pause.id, ownerId, pause.sync_version + 1);
      }
    }
  });
  await refreshRecurringTasks(db, ownerId);
}

export async function deleteArchivedSubject(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const subject = await db.getFirstAsync<SubjectRow>(
      'SELECT * FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!subject) return;
    if (!subject.archived_at) throw new Error('A disciplina precisa estar arquivada para ser excluída.');

    const deletedAt = nextUpdatedAt(subject.updated_at);
    const version = await enqueueChange(db, 'subjects', id, ownerId, subject.sync_version);
    // Keep dependent rows for backup and sync. The subject's deletion hides them in the app.
    await db.runAsync('UPDATE subjects SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      deletedAt, deletedAt, version, id, ownerId);
  });
}

export async function listTasks(
  db: SQLiteDatabase,
  ownerId: string,
  filter: 'pending' | 'completed' | 'history' | 'all' = 'all',
  taskId?: string,
): Promise<TaskWithSubject[]> {
  const rows = await db.getAllAsync<TaskRow & {
    subject_name: string | null; subject_color_id: ColorId | null; subject_archived_at: string | null;
    frequency: 'daily' | 'weekly' | 'monthly' | null; weekdays_mask: number;
    start_date: string; end_date: string | null; anchor_date: string; series_missed_policy: 'carry' | 'close';
  }>(
    `SELECT tasks.*, subjects.name AS subject_name, COALESCE(subjects.custom_color, subjects.color_id) AS subject_color_id,
       subjects.archived_at AS subject_archived_at, task_series.frequency, task_series.weekdays_mask,
       task_series.start_date, task_series.end_date, task_series.anchor_date,
       task_series.missed_policy AS series_missed_policy
     FROM tasks LEFT JOIN subjects ON subjects.id = tasks.subject_id AND subjects.owner_id = tasks.owner_id
     LEFT JOIN task_series ON task_series.id=tasks.series_id AND task_series.owner_id=tasks.owner_id
     WHERE tasks.owner_id=? AND (? IS NULL OR tasks.id=?) AND subjects.deleted_at IS NULL AND (
       tasks.deleted_at IS NULL OR EXISTS (
         SELECT 1 FROM task_notes WHERE task_notes.task_id=tasks.id
           AND task_notes.owner_id=tasks.owner_id AND task_notes.deleted_at IS NULL
       )
     )
     ORDER BY tasks.completed ASC, tasks.due_date IS NULL, tasks.due_date ASC,
       tasks.due_time ASC, tasks.updated_at DESC`, ownerId, taskId ?? null, taskId ?? null,
  );
  return rows.map((row): TaskWithSubject => {
    const task = taskFromRow(row);
    return {
      ...task, subjectName: row.subject_name ?? 'Sem disciplina',
      subjectColorId: row.subject_color_id, subjectArchivedAt: row.subject_archived_at,
      status: row.deleted_at ? 'cancelled' : taskStatus(task),
      recurrence: row.frequency ? {
        frequency: row.frequency, weekdays: weekdaysFromMask(row.weekdays_mask), startDate: row.start_date,
        endDate: row.end_date, anchorDate: row.anchor_date, missedPolicy: row.series_missed_policy,
      } : null,
    };
  }).filter((task) => filter === 'all' || (filter === 'history' ? task.status !== 'pending' : task.status === filter));
}

export async function saveTask(
  db: SQLiteDatabase,
  ownerId: string,
  input: TaskInput,
): Promise<string> {
  return localTransaction(db, async () => {
    const old = input.id ? await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=?', input.id, ownerId) : null;
    if (old?.series_id && old.recurrence_root_id && old.occurrence_date) {
      if (!input.dueDate) throw new Error('Informe a data desta ocorrência.');
      return writeTask(db, ownerId, input, { seriesId: old.series_id, rootId: old.recurrence_root_id,
        occurrenceDate: old.occurrence_date, isOverride: true, missedPolicy: old.missed_policy });
    }
    return writeTask(db, ownerId, input);
  });
}

export async function setTaskCompleted(db: SQLiteDatabase, ownerId: string, id: string, completed: boolean): Promise<void> {
  await localTransaction(db, async () => {
    const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId);
    if (!row || (row.completed === 1) === completed) return;
    const updatedAt = nextUpdatedAt(row.updated_at);
    const version = await enqueueChange(db, 'tasks', id, ownerId, row.sync_version);
    await db.runAsync(
      'UPDATE tasks SET completed=?, completed_at=?, updated_at=?, sync_version=?, is_override=CASE WHEN series_id IS NULL THEN is_override ELSE 1 END WHERE id=? AND owner_id=?',
      completed ? 1 : 0, completed ? updatedAt : null, updatedAt, version, id, ownerId,
    );
  });
}

export async function deleteTask(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const row = await db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId);
    if (!row) return;
    await tombstoneTask(db, row, nextUpdatedAt(row.updated_at), row.series_id ? 1 : row.is_override);
  });
}

export async function listDaySchedule(
  db: SQLiteDatabase,
  ownerId: string,
  weekday: number,
): Promise<Array<ScheduleSlot & { subjectName: string; subjectColorId: ColorId; teacher: string | null }>> {
  const rows = await db.getAllAsync<ScheduleRow & { subject_name: string; subject_color_id: ColorId; teacher: string | null }>(
    `SELECT schedule_slots.*, subjects.name AS subject_name, COALESCE(subjects.custom_color, subjects.color_id) AS subject_color_id,
       CASE WHEN subjects.kind='academic' THEN subjects.teacher END AS teacher
     FROM schedule_slots JOIN subjects ON subjects.id = schedule_slots.subject_id
       AND subjects.owner_id = schedule_slots.owner_id
     WHERE schedule_slots.owner_id=? AND schedule_slots.weekday=?
       AND schedule_slots.deleted_at IS NULL AND subjects.deleted_at IS NULL
       AND subjects.archived_at IS NULL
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
  await localTransaction(db, async () => {
    await assertNoUnsyncedAttachments(db, ownerId);
    await db.runAsync('DELETE FROM local_note_attachments WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM sync_queue WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM custom_themes WHERE owner_id=?', ownerId);
      await db.runAsync('DELETE FROM note_label_links WHERE owner_id=?', ownerId);
      await db.runAsync('DELETE FROM note_labels WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM subject_note_versions WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM subject_notes WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM task_notes WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM tasks WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM task_series WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM subject_pauses WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM schedule_slots WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM subjects WHERE owner_id=?', ownerId);
    await db.runAsync('DELETE FROM app_meta WHERE substr(key,1,?)=?',
      `note-draft:[${JSON.stringify(ownerId)},`.length, `note-draft:[${JSON.stringify(ownerId)},`);
  });
}
