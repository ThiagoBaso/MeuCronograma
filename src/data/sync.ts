import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { chooseConflictWinner } from './syncPolicy';
import { supabase as configuredClient } from './supabase';
import type { Database } from './database.types';

type Table = 'subjects' | 'schedule_slots' | 'tasks';
const TABLES: Table[] = ['subjects', 'schedule_slots', 'tasks'];

interface QueueRow {
  entity_type: Table;
  entity_id: string;
  owner_id: string;
  version: number;
}

interface SyncRow {
  id: string;
  owner_id: string;
  updated_at: string;
  deleted_at: string | null;
  sync_version: number;
  [key: string]: unknown;
}

function getClient(client: SupabaseClient<Database> | null | undefined): SupabaseClient<Database> {
  const result = client ?? configuredClient;
  if (!result) throw new Error('A sincronização na nuvem ainda não está configurada.');
  return result;
}

async function loadLocal(db: SQLiteDatabase, table: Table, id: string, ownerId: string): Promise<SyncRow | null> {
  return db.getFirstAsync<SyncRow>(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`, id, ownerId);
}

function remotePayload(row: SyncRow, userId: string): Record<string, unknown> {
  const { owner_id: _ownerId, sync_version: _version, ...rest } = row;
  if (rest.completed !== undefined) rest.completed = Boolean(rest.completed);
  return { ...rest, user_id: userId };
}

async function applyRemoteRow(
  db: SQLiteDatabase,
  table: Table,
  row: Record<string, unknown>,
  ownerId: string,
  expectedLocalVersion?: number,
) {
  const values = { ...row, owner_id: ownerId } as Record<string, unknown>;
  delete values.user_id;
  if (table === 'tasks' && values.completed !== undefined) values.completed = values.completed ? 1 : 0;
  values.sync_version = expectedLocalVersion ?? 1;
  const columns = Object.keys(values);
  const placeholders = columns.map(() => '?').join(', ');
  const updates = columns.filter((column) => column !== 'id' && column !== 'owner_id' && column !== 'sync_version')
    .map((column) => `${column}=excluded.${column}`).join(', ');
  const params = columns.map((column) => {
    const value = values[column];
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' || typeof value === 'number') return value;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return JSON.stringify(value);
  });
  const ownerMatch = expectedLocalVersion === undefined
    ? `NOT EXISTS (SELECT 1 FROM sync_queue WHERE entity_type='${table}' AND entity_id=excluded.id AND owner_id=excluded.owner_id)`
    : `${table}.sync_version=?`;
  await db.runAsync(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})
     ON CONFLICT (id) DO UPDATE SET ${updates}
     WHERE ${table}.owner_id=excluded.owner_id AND ${ownerMatch}`,
    ...params,
    ...(expectedLocalVersion === undefined ? [] : [expectedLocalVersion]),
  );
}

async function moveGuestRecords(db: SQLiteDatabase, guestOwnerId: string, userId: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const table of TABLES) {
      await db.runAsync(`UPDATE ${table} SET owner_id=? WHERE owner_id=?`, userId, guestOwnerId);
    }
    await db.runAsync('UPDATE sync_queue SET owner_id=? WHERE owner_id=?', userId, guestOwnerId);
  });
}

async function pushPending(db: SQLiteDatabase, client: SupabaseClient<Database>, userId: string): Promise<void> {
  const pending = await db.getAllAsync<QueueRow>(
    `SELECT entity_type, entity_id, owner_id, version FROM sync_queue WHERE owner_id=?
     ORDER BY CASE entity_type WHEN 'subjects' THEN 0 WHEN 'schedule_slots' THEN 1 ELSE 2 END, queued_at`,
    userId,
  );

  for (const item of pending) {
    const local = await loadLocal(db, item.entity_type, item.entity_id, userId);
    if (!local) {
      await db.runAsync(
        'DELETE FROM sync_queue WHERE entity_type=? AND entity_id=? AND owner_id=? AND version=?',
        item.entity_type, item.entity_id, userId, item.version,
      );
      continue;
    }

    const remoteResult = await client.from(item.entity_type as never).select('*')
      .eq('id', item.entity_id).eq('user_id', userId).maybeSingle();
    if (remoteResult.error) throw remoteResult.error;

    let resolvedRemote = remoteResult.data as Record<string, unknown> | null;
    if (resolvedRemote && chooseConflictWinner(local.updated_at, String(resolvedRemote.updated_at)) === 'remote') {
      await applyRemoteRow(db, item.entity_type, resolvedRemote, userId, item.version);
    } else {
      const upload = await client.from(item.entity_type as never)
        .upsert(remotePayload(local, userId) as never, { onConflict: 'id' }).select('*').single();
      if (upload.error) throw upload.error;
      resolvedRemote = upload.data as Record<string, unknown>;
      await applyRemoteRow(db, item.entity_type, resolvedRemote, userId, item.version);
    }

    const latestLocal = await loadLocal(db, item.entity_type, item.entity_id, userId);
    if (!latestLocal || latestLocal.sync_version !== item.version) continue;
    await db.runAsync(
      'DELETE FROM sync_queue WHERE entity_type=? AND entity_id=? AND owner_id=? AND version=?',
      item.entity_type, item.entity_id, userId, item.version,
    );
  }
}

async function pullRemote(db: SQLiteDatabase, client: SupabaseClient<Database>, userId: string): Promise<void> {
  for (const table of TABLES) {
    const response = await client.from(table as never).select('*').eq('user_id', userId);
    if (response.error) throw response.error;

    for (const remote of (response.data ?? []) as Record<string, unknown>[]) {
      const local = await loadLocal(db, table, String(remote.id), userId);
      if (!local) {
        await applyRemoteRow(db, table, remote, userId);
        continue;
      }
      const queued = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) AS count FROM sync_queue WHERE entity_type=? AND entity_id=? AND owner_id=?',
        table, String(remote.id), userId,
      );
      if ((queued?.count ?? 0) === 0 || chooseConflictWinner(local.updated_at, String(remote.updated_at)) === 'remote') {
        await applyRemoteRow(db, table, remote, userId);
      }
    }
  }
}

export async function synchronizeAccount(
  db: SQLiteDatabase,
  userId: string,
  guestOwnerId: string,
  clientOverride?: SupabaseClient<Database> | null,
): Promise<void> {
  const client = getClient(clientOverride);
  await moveGuestRecords(db, guestOwnerId, userId);
  await pushPending(db, client, userId);
  await pullRemote(db, client, userId);
}

export async function getPendingCount(db: SQLiteDatabase, ownerId: string): Promise<number> {
  const result = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id=?', ownerId,
  );
  return result?.count ?? 0;
}
