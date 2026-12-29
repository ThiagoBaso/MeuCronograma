import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { chooseConflictWinner } from './syncPolicy';
import { supabase as configuredClient } from './supabase';
import type { Database } from './database.types';
import { localTransaction } from './localTransaction';
import { refreshRecurringTasks } from './recurringTasks';
import { recordNoteVersion, type NoteSnapshot } from './noteVersions';
import { SYNC_TABLES as TABLES, SYNC_PAGE_SIZE } from './syncTables';
import { appearanceKey, colorChoicesKey, readThemeColorChoices } from './customThemes';
import { isCustomColor } from '@/types/domain';

type Table = keyof Database['public']['Tables'];
type RemoteColor = Database['public']['Tables']['record_custom_colors']['Row'];
type ColorIndex = Map<string, RemoteColor>;
const colorTables = ['subjects', 'tasks', 'task_series'] as const;
function keepsCustomColor(table: string): table is RemoteColor['entity_type'] {
  return colorTables.some((value) => value === table);
}
const colorKey = (table: string, id: unknown) => `${table}:${String(id)}`;

function matchedColor(colors: ColorIndex, table: Table, row: Record<string, unknown>): string | null {
  const color = colors.get(colorKey(table, row.id));
  return color && isCustomColor(color.color) && Date.parse(color.updated_at) === Date.parse(String(row.updated_at)) ? color.color : null;
}

async function fetchColors(client: SupabaseClient<Database>, userId: string): Promise<ColorIndex> {
  const colors: ColorIndex = new Map();
  for (const table of colorTables) {
    let cursor: string | undefined;
    for (;;) {
      let query = client.from('record_custom_colors').select('id,user_id,entity_type,color,updated_at')
        .eq('user_id', userId).eq('entity_type', table).order('id', { ascending: true }).limit(SYNC_PAGE_SIZE);
      if (cursor) query = query.gt('id', cursor);
      const { data, error } = await query;
      if (error?.code === 'PGRST205') return colors;
      if (error) throw error;
      if (!data?.length) break;
      for (const row of data) {
        if (!row.id || (cursor && row.id <= cursor) || row.user_id !== userId || row.entity_type !== table) {
          throw new Error('A nuvem retornou uma página de cores inválida.');
        }
        colors.set(colorKey(table, row.id), row);
        cursor = row.id;
      }
    }
  }
  return colors;
}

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
  return localTransaction(db, () => db.getFirstAsync<SyncRow>(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`, id, ownerId));
}

function remotePayload(row: SyncRow, userId: string): Record<string, unknown> {
  const { owner_id: _ownerId, sync_version: _version, custom_color: _color, ...rest } = row;
  if (rest.completed !== undefined) rest.completed = Boolean(rest.completed);
  if (rest.is_override !== undefined) rest.is_override = Boolean(rest.is_override);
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
  if (table === 'tasks' && values.is_override !== undefined) values.is_override = values.is_override ? 1 : 0;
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
  await localTransaction(db, async () => {
    if (table === 'subject_notes') {
      const previous = await db.getFirstAsync<SyncRow & NoteSnapshot>(
        'SELECT * FROM subject_notes WHERE id=? AND owner_id=?', String(row.id), ownerId,
      );
      const pending = await db.getFirstAsync<{ version: number }>(
        "SELECT version FROM sync_queue WHERE entity_type='subject_notes' AND entity_id=? AND owner_id=?", String(row.id), ownerId,
      );
      const canApply = expectedLocalVersion === undefined ? !pending : previous?.sync_version === expectedLocalVersion;
      if (previous && canApply && (previous.title !== values.title || previous.content !== values.content
        || (previous.document_json ?? null) !== (values.document_json ?? null))) {
        await recordNoteVersion(db, ownerId, previous, 'before_sync', true);
      }
    }
    await db.runAsync(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})
     ON CONFLICT (id) DO UPDATE SET ${updates}
     WHERE ${table}.owner_id=excluded.owner_id AND ${ownerMatch}`,
    ...params,
    ...(expectedLocalVersion === undefined ? [] : [expectedLocalVersion]),
    );
  });
}

async function moveGuestRecords(db: SQLiteDatabase, guestOwnerId: string, userId: string): Promise<void> {
  if (guestOwnerId === userId) return;
  await localTransaction(db, async () => {
    for (const table of TABLES) {
      await db.runAsync(`UPDATE ${table} SET owner_id=? WHERE owner_id=?`, userId, guestOwnerId);
    }
    await db.runAsync(`INSERT INTO app_meta(key,value) SELECT ?,value FROM app_meta WHERE key=?
      ON CONFLICT(key) DO NOTHING`, appearanceKey(userId), appearanceKey(guestOwnerId));
    await db.runAsync('DELETE FROM app_meta WHERE key=?', appearanceKey(guestOwnerId));
    const guestColors = await readThemeColorChoices(db, guestOwnerId);
    if (guestColors.length) {
      const accountColors = await readThemeColorChoices(db, userId);
      const mergedColors = [...new Set([...guestColors, ...accountColors])].slice(0, 12);
      await db.runAsync('INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        colorChoicesKey(userId), JSON.stringify(mergedColors));
    }
    await db.runAsync('DELETE FROM app_meta WHERE key=?', colorChoicesKey(guestOwnerId));
    const draftPrefix = `note-draft:[${JSON.stringify(guestOwnerId)},`;
    const drafts = await db.getAllAsync<{ key: string; value: string }>(
      'SELECT key,value FROM app_meta WHERE substr(key,1,?)=?', draftPrefix.length, draftPrefix);
    for (const draft of drafts) {
      const parts = JSON.parse(draft.key.slice('note-draft:'.length));
      parts[0] = userId;
      await db.runAsync('INSERT INTO app_meta(key,value) VALUES (?,?)', `note-draft:${JSON.stringify(parts)}`, draft.value);
      await db.runAsync('DELETE FROM app_meta WHERE key=?', draft.key);
    }
    // File keys remain local when a visitor becomes an account. Storage uses
    // owner/id paths, independent from device paths and backup locations.
    await db.runAsync('UPDATE local_note_attachments SET owner_id=? WHERE owner_id=?', userId, guestOwnerId);
    await db.runAsync(`INSERT INTO backup_imports(owner_id,backup_id,fingerprint,imported_at)
      SELECT ?,backup_id,fingerprint,imported_at FROM backup_imports WHERE owner_id=?
      ON CONFLICT(owner_id,backup_id) DO NOTHING`, userId, guestOwnerId);
    await db.runAsync('DELETE FROM backup_imports WHERE owner_id=?', guestOwnerId);
    await db.runAsync('UPDATE sync_queue SET owner_id=? WHERE owner_id=?', userId, guestOwnerId);
  });
}

async function pushPendingItem(db: SQLiteDatabase, client: SupabaseClient<Database>, userId: string, item: QueueRow, colors: ColorIndex): Promise<void> {
  const local = await loadLocal(db, item.entity_type, item.entity_id, userId);
  if (!local) {
    await localTransaction(db, () => db.runAsync(
      'DELETE FROM sync_queue WHERE entity_type=? AND entity_id=? AND owner_id=? AND version=?',
      item.entity_type, item.entity_id, userId, item.version,
    ));
    return;
  }

  const remoteResult = await client.from(item.entity_type as never).select('*')
    .eq('id', item.entity_id).eq('user_id', userId).maybeSingle();
  if (remoteResult.error) throw remoteResult.error;

  let resolvedRemote = remoteResult.data as Record<string, unknown> | null;
  // Generated snapshots must never replace an explicit edit/completion from another device.
  const preserveRemoteOccurrence = item.entity_type === 'tasks' && Boolean(local.series_id) && !local.is_override &&
    (resolvedRemote?.is_override === true || resolvedRemote?.completed === true);
  const remoteWins = resolvedRemote && (preserveRemoteOccurrence || chooseConflictWinner(local.updated_at, String(resolvedRemote.updated_at)) === 'remote');
  if (!remoteWins) {
    const upload = await client.from(item.entity_type as never)
      .upsert(remotePayload(local, userId) as never, { onConflict: 'id' }).select('*').single();
    if (upload.error) throw upload.error;
    resolvedRemote = upload.data as Record<string, unknown>;
  }
  if (!resolvedRemote) throw new Error('Não foi possível confirmar a alteração na nuvem.');
  if (keepsCustomColor(item.entity_type)) {
    const existingColor = matchedColor(colors, item.entity_type, resolvedRemote);
    // If only the color upload failed previously, retry it for the same base edit.
    if (isCustomColor(local.custom_color) && existingColor === null &&
      Date.parse(local.updated_at) === Date.parse(String(resolvedRemote.updated_at)) && resolvedRemote.color_id === local.color_id) {
      const row: RemoteColor = { id: local.id, user_id: userId, entity_type: item.entity_type,
        color: local.custom_color.toUpperCase(), updated_at: local.updated_at };
      const { data, error } = await client.from('record_custom_colors').upsert(row, { onConflict: 'user_id,entity_type,id' })
        .select('id,user_id,entity_type,color,updated_at').single();
      if (error) throw error;
      if (data.id !== local.id || data.user_id !== userId || data.entity_type !== item.entity_type) {
        throw new Error('Não foi possível confirmar a cor na nuvem.');
      }
      colors.set(colorKey(item.entity_type, local.id), data);
    }
    resolvedRemote = { ...resolvedRemote, custom_color: matchedColor(colors, item.entity_type, resolvedRemote) };
  }
  await applyRemoteRow(db, item.entity_type, resolvedRemote, userId, item.version);

  const latestLocal = await loadLocal(db, item.entity_type, item.entity_id, userId);
  if (!latestLocal || latestLocal.sync_version !== item.version) return;
  await localTransaction(db, () => db.runAsync(
    'DELETE FROM sync_queue WHERE entity_type=? AND entity_id=? AND owner_id=? AND version=?',
    item.entity_type, item.entity_id, userId, item.version,
  ));
}

async function pushPending(db: SQLiteDatabase, client: SupabaseClient<Database>, userId: string, colors: ColorIndex): Promise<void> {
  for (const table of TABLES) {
    let cursor = '';
    while (true) {
      const pending = await db.getAllAsync<QueueRow>(
        `SELECT entity_type,entity_id,owner_id,version FROM sync_queue
         WHERE owner_id=? AND entity_type=? AND entity_id>? ORDER BY entity_id LIMIT ?`,
        userId, table, cursor, SYNC_PAGE_SIZE,
      );
      if (pending.length === 0) break;
      for (const item of pending) await pushPendingItem(db, client, userId, item, colors);
      // A queue row can change while being uploaded. Its version guard keeps it
      // pending for the next pass; deleting rows cannot shift this ID cursor.
      cursor = pending[pending.length - 1].entity_id;
    }
  }
}

async function pullRemote(db: SQLiteDatabase, client: SupabaseClient<Database>, userId: string, colors: ColorIndex): Promise<void> {
  for (const table of TABLES) {
    let cursor: string | null = null;
    while (true) {
      let query = client.from(table as never).select('*').eq('user_id', userId)
        .order('id', { ascending: true }).limit(SYNC_PAGE_SIZE);
      if (cursor) query = query.gt('id', cursor);
      const response = await query;
      if (response.error) throw response.error;
      const rows = (response.data ?? []) as Record<string, unknown>[];
      // Do not stop on a short page: the server may enforce a smaller limit.
      if (rows.length === 0) break;
      for (const row of rows) {
        const remote = keepsCustomColor(table) ? { ...row, custom_color: matchedColor(colors, table, row) } : row;
        if (typeof remote.id !== 'string' || (cursor !== null && remote.id <= cursor) || remote.user_id !== userId) {
          throw new Error('A nuvem retornou uma página de sincronização inválida. Tente novamente.');
        }
        cursor = remote.id;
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
}

export async function synchronizeAccount(
  db: SQLiteDatabase,
  userId: string,
  guestOwnerId: string,
  clientOverride?: SupabaseClient<Database> | null,
): Promise<void> {
  const client = getClient(clientOverride);
  const colors = await fetchColors(client, userId);
  await moveGuestRecords(db, guestOwnerId, userId);
  await pushPending(db, client, userId, colors);
  await pullRemote(db, client, userId, colors);
  await refreshRecurringTasks(db, userId);
  await pushPending(db, client, userId, colors);
}

export async function getPendingCount(db: SQLiteDatabase, ownerId: string): Promise<number> {
  const result = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id=?', ownerId,
  );
  return result?.count ?? 0;
}
