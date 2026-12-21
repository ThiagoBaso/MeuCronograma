import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { SyncTable } from './syncTables';

export const DATABASE_NAME = 'meucronograma.db';

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = version?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS subjects (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL,
        name TEXT NOT NULL,
        teacher TEXT,
        color_id TEXT NOT NULL CHECK (color_id IN ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_version INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS schedule_slots (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL,
        subject_id TEXT NOT NULL REFERENCES subjects(id),
        weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        room TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_version INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL,
        subject_id TEXT NOT NULL REFERENCES subjects(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        due_date TEXT NOT NULL,
        color_id TEXT NOT NULL CHECK (color_id IN ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
        completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_version INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS sync_queue (
        entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects', 'schedule_slots', 'tasks')),
        entity_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        queued_at TEXT NOT NULL,
        PRIMARY KEY (entity_type, entity_id, owner_id)
      );

      CREATE INDEX IF NOT EXISTS idx_subjects_owner ON subjects(owner_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_schedule_owner_day ON schedule_slots(owner_id, weekday, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_tasks_owner_due ON tasks(owner_id, due_date, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_sync_queue_owner ON sync_queue(owner_id, queued_at);
      PRAGMA user_version = 1;
    `);
  }

  if (currentVersion < 2) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE subjects ADD COLUMN kind TEXT NOT NULL DEFAULT 'academic'
          CHECK (kind IN ('academic', 'everyday'));
        ALTER TABLE subjects ADD COLUMN archived_at TEXT;

        CREATE TABLE tasks_v2 (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          subject_id TEXT REFERENCES subjects(id),
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          due_date TEXT,
          due_time TEXT CHECK (due_time IS NULL OR (
            length(due_time) = 5 AND due_time GLOB '[0-2][0-9]:[0-5][0-9]'
            AND due_time < '24:00' AND due_date IS NOT NULL
          )),
          color_id TEXT NOT NULL CHECK (color_id IN ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
          completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        INSERT INTO tasks_v2
          (id, owner_id, subject_id, title, description, due_date, color_id, completed, updated_at, deleted_at, sync_version)
          SELECT id, owner_id, subject_id, title, description, due_date, color_id, completed, updated_at, deleted_at, sync_version
          FROM tasks;
        DROP TABLE tasks;
        ALTER TABLE tasks_v2 RENAME TO tasks;
        CREATE INDEX idx_tasks_owner_due ON tasks(owner_id, due_date, deleted_at);
        CREATE INDEX idx_subjects_owner_archive ON subjects(owner_id, archived_at, deleted_at);
        PRAGMA user_version = 2;
      `);
    });
  }

  if (currentVersion < 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE task_series (
          id TEXT PRIMARY KEY NOT NULL,
          root_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          subject_id TEXT REFERENCES subjects(id),
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          color_id TEXT NOT NULL CHECK (color_id IN ('red', 'blue', 'purple', 'yellow', 'green', 'orange')),
          due_time TEXT,
          frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly')),
          weekdays_mask INTEGER NOT NULL DEFAULT 0 CHECK (weekdays_mask BETWEEN 0 AND 127),
          start_date TEXT NOT NULL,
          end_date TEXT,
          anchor_date TEXT NOT NULL,
          missed_policy TEXT NOT NULL CHECK (missed_policy IN ('carry', 'close')),
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_series_owner ON task_series(owner_id, deleted_at, start_date);
        CREATE TABLE subject_pauses (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          subject_id TEXT NOT NULL REFERENCES subjects(id),
          started_at TEXT NOT NULL,
          ended_at TEXT,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_pauses_subject ON subject_pauses(owner_id, subject_id);
        INSERT INTO subject_pauses (id, owner_id, subject_id, started_at, updated_at)
          SELECT id, owner_id, id, archived_at, updated_at FROM subjects
          WHERE archived_at IS NOT NULL AND deleted_at IS NULL;
        ALTER TABLE tasks ADD COLUMN series_id TEXT REFERENCES task_series(id);
        ALTER TABLE tasks ADD COLUMN recurrence_root_id TEXT;
        ALTER TABLE tasks ADD COLUMN occurrence_date TEXT;
        ALTER TABLE tasks ADD COLUMN is_override INTEGER NOT NULL DEFAULT 0 CHECK (is_override IN (0, 1));
        ALTER TABLE tasks ADD COLUMN missed_policy TEXT NOT NULL DEFAULT 'carry' CHECK (missed_policy IN ('carry', 'close'));
        ALTER TABLE tasks ADD COLUMN completed_at TEXT;
        CREATE UNIQUE INDEX idx_task_occurrence ON tasks(owner_id, recurrence_root_id, occurrence_date);

        CREATE TABLE sync_queue_v3 (
          entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects', 'schedule_slots', 'tasks', 'task_series', 'subject_pauses')),
          entity_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          queued_at TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id, owner_id)
        );
        INSERT INTO sync_queue_v3 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v3 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id, queued_at);
        INSERT INTO sync_queue (entity_type, entity_id, owner_id, version, queued_at)
          SELECT 'subject_pauses', id, owner_id, sync_version, updated_at FROM subject_pauses;
        PRAGMA user_version = 3;
      `);
    });
  }

  if (currentVersion < 4) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE task_notes (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          text TEXT NOT NULL CHECK (length(trim(text)) > 0),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_task_notes_owner_task ON task_notes(owner_id, task_id, created_at);
        CREATE TABLE sync_queue_v4 (
          entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects', 'schedule_slots', 'tasks', 'task_series', 'subject_pauses', 'task_notes')),
          entity_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          queued_at TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id, owner_id)
        );
        INSERT INTO sync_queue_v4 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v4 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id, queued_at);
        PRAGMA user_version = 4;
      `);
    });
  }

  if (currentVersion < 5) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE subject_notes (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          subject_id TEXT NOT NULL REFERENCES subjects(id),
          title TEXT NOT NULL CHECK (length(trim(title)) > 0),
          content TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_subject_notes_owner_subject ON subject_notes(owner_id, subject_id, updated_at);
        CREATE TABLE sync_queue_v5 (
          entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects', 'schedule_slots', 'tasks', 'task_series', 'subject_pauses', 'task_notes', 'subject_notes')),
          entity_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          queued_at TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id, owner_id)
        );
        INSERT INTO sync_queue_v5 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v5 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id, queued_at);
        PRAGMA user_version = 5;
      `);
    });
  }

  if (currentVersion < 6) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE subject_notes ADD COLUMN document_json TEXT;
        PRAGMA user_version = 6;
      `);
    });
  }
  if (currentVersion < 7) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE subject_notes ADD COLUMN parent_note_id TEXT CHECK (parent_note_id IS NULL OR parent_note_id <> id);
        CREATE INDEX idx_subject_notes_parent ON subject_notes(owner_id, subject_id, parent_note_id);
        PRAGMA user_version = 7;
      `);
    });
  }
  if (currentVersion < 8) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE subject_notes ADD COLUMN favorited_at TEXT;
        PRAGMA user_version = 8;
      `);
    });
  }
  if (currentVersion < 9) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE subject_note_versions (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          note_id TEXT NOT NULL REFERENCES subject_notes(id),
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          document_json TEXT,
          note_updated_at TEXT NOT NULL,
          kind TEXT NOT NULL CHECK (kind IN ('automatic', 'manual', 'before_delete', 'before_restore', 'restored', 'before_sync')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_note_versions_owner_note ON subject_note_versions(owner_id, note_id, created_at);
        CREATE TABLE sync_queue_v9 (
          entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects', 'schedule_slots', 'tasks', 'task_series', 'subject_pauses', 'task_notes', 'subject_notes', 'subject_note_versions')),
          entity_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          queued_at TEXT NOT NULL,
          PRIMARY KEY (entity_type, entity_id, owner_id)
        );
        INSERT INTO sync_queue_v9 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v9 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id, queued_at);
        PRAGMA user_version = 9;
      `);
    });
  }
  if (currentVersion < 10) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE local_note_attachments (
          id TEXT PRIMARY KEY NOT NULL,
          owner_id TEXT NOT NULL,
          note_id TEXT NOT NULL REFERENCES subject_notes(id),
          name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 0 AND 26214400),
          storage_key TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL
        );
        CREATE INDEX idx_local_attachments_owner ON local_note_attachments(owner_id, note_id);
        PRAGMA user_version = 10;
      `);
    });
  }
  if (currentVersion < 11) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE backup_imports (
          owner_id TEXT NOT NULL,
          backup_id TEXT NOT NULL,
          fingerprint TEXT NOT NULL,
          imported_at TEXT NOT NULL,
          PRIMARY KEY (owner_id, backup_id)
        );
        CREATE INDEX idx_queue_owner_entity ON sync_queue(owner_id,entity_type,entity_id);
        PRAGMA user_version = 11;
      `);
    });
  }
  if (currentVersion < 12) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE local_note_attachments ADD COLUMN backed_up_at TEXT;
        PRAGMA user_version = 12;
      `);
    });
  }
  if (currentVersion < 13) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE local_note_attachments ADD COLUMN sha256 TEXT;
        ALTER TABLE local_note_attachments ADD COLUMN uploaded_at TEXT;
        ALTER TABLE local_note_attachments ADD COLUMN local_available INTEGER NOT NULL DEFAULT 1 CHECK (local_available IN (0,1));
        CREATE INDEX idx_attachment_transfer ON local_note_attachments(owner_id,local_available,uploaded_at,id);
        PRAGMA user_version = 13;
      `);
    });
  }
  if (currentVersion < 14) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE note_labels (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, sync_version INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE note_label_links (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, note_id TEXT NOT NULL REFERENCES subject_notes(id), label_id TEXT NOT NULL REFERENCES note_labels(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, sync_version INTEGER NOT NULL DEFAULT 1);
        CREATE INDEX idx_note_labels_owner ON note_labels(owner_id,id);
        CREATE INDEX idx_note_label_links_owner_note ON note_label_links(owner_id,note_id,label_id);
        CREATE TABLE sync_queue_v14 (entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects','schedule_slots','tasks','task_series','subject_pauses','task_notes','subject_notes','subject_note_versions','note_labels','note_label_links')), entity_id TEXT NOT NULL, owner_id TEXT NOT NULL, version INTEGER NOT NULL, queued_at TEXT NOT NULL, PRIMARY KEY(entity_type,entity_id,owner_id));
        INSERT INTO sync_queue_v14 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v14 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id);
        CREATE INDEX idx_queue_owner_entity ON sync_queue(owner_id,entity_type,entity_id);
        PRAGMA user_version = 14;
      `);
    });
  }
  if (currentVersion < 15) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        ALTER TABLE tasks ADD COLUMN reminder_minutes INTEGER CHECK (reminder_minutes IS NULL OR reminder_minutes IN (0,5,10,15,30,60));
        ALTER TABLE task_series ADD COLUMN reminder_minutes INTEGER CHECK (reminder_minutes IS NULL OR reminder_minutes IN (0,5,10,15,30,60));
        PRAGMA user_version = 15;
      `);
    });
  }
  if (currentVersion < 16) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE custom_themes (
          id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
          base TEXT NOT NULL CHECK (base IN ('light','dark')),
          primary_color TEXT NOT NULL, secondary_color TEXT NOT NULL,
          background_color TEXT NOT NULL, surface_color TEXT NOT NULL, text_color TEXT NOT NULL,
          updated_at TEXT NOT NULL, deleted_at TEXT, sync_version INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX idx_custom_themes_owner ON custom_themes(owner_id,id);
        CREATE TABLE sync_queue_v16 (
          entity_type TEXT NOT NULL CHECK (entity_type IN ('subjects','schedule_slots','tasks','task_series','subject_pauses','task_notes','subject_notes','subject_note_versions','note_labels','note_label_links','custom_themes')),
          entity_id TEXT NOT NULL, owner_id TEXT NOT NULL, version INTEGER NOT NULL, queued_at TEXT NOT NULL,
          PRIMARY KEY(entity_type,entity_id,owner_id)
        );
        INSERT INTO sync_queue_v16 SELECT * FROM sync_queue;
        DROP TABLE sync_queue;
        ALTER TABLE sync_queue_v16 RENAME TO sync_queue;
        CREATE INDEX idx_sync_queue_owner ON sync_queue(owner_id);
        CREATE INDEX idx_queue_owner_entity ON sync_queue(owner_id,entity_type,entity_id);
        PRAGMA user_version = 16;
      `);
    });
  }
  if (currentVersion < 17) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`ALTER TABLE custom_themes ADD COLUMN advanced_colors TEXT NOT NULL DEFAULT '{}'; PRAGMA user_version = 17;`);
    });
  }
  if (currentVersion < 18) {
    await db.withTransactionAsync(async () => {
      for (const table of ['subjects', 'tasks', 'task_series']) {
        await db.execAsync(`ALTER TABLE ${table} ADD COLUMN custom_color TEXT
          CHECK (custom_color IS NULL OR custom_color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]');`);
      }
      await db.execAsync('PRAGMA user_version = 18;');
    });
  }
}

export async function getGuestOwnerId(db: SQLiteDatabase): Promise<string> {
  const existing = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_meta WHERE key = 'guest_owner_id'",
  );
  if (existing) return existing.value;

  const id = `guest:${randomUUID()}`;
  await db.runAsync("INSERT INTO app_meta (key, value) VALUES ('guest_owner_id', ?)", id);
  return id;
}

export async function queueSync(
  db: SQLiteDatabase,
  entityType: SyncTable,
  entityId: string,
  ownerId: string,
  version: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_queue (entity_type, entity_id, owner_id, version, queued_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (entity_type, entity_id, owner_id) DO UPDATE SET
       version = excluded.version,
       queued_at = excluded.queued_at`,
    entityType,
    entityId,
    ownerId,
    version,
    new Date().toISOString(),
  );
}
