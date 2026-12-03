import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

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
  entityType: 'subjects' | 'schedule_slots' | 'tasks',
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
