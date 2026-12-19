import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { BACKUP_COLUMNS, validateBackupData, type BackupAttachment, type BackupData, type BackupRow } from './backupFormat';
import { BACKUP_TABLES } from './syncTables';
import { localTransaction } from './localTransaction';
import { occurrenceId } from './recurringTasks';
import { internalNoteId, noteLink, noteInlineContents, readNoteDocument, type NoteBlock } from '@/types/noteDocument';
import { attachmentStorageKey } from '@/types/noteAttachments';

export async function captureBackup(db: SQLiteDatabase, ownerId: string) {
  return localTransaction(db, async () => {
    const tables = {} as BackupData['tables'];
    let count = 0;
    for (const table of BACKUP_TABLES) {
      tables[table] = await db.getAllAsync<BackupRow>(`SELECT ${BACKUP_COLUMNS[table].join(',')} FROM ${table} WHERE owner_id=? ORDER BY id LIMIT 100001`, ownerId);
      count += tables[table].length;
      if (count > 100000) throw new Error('Este formato permite até 100.000 registros por backup.');
    }
    const files = await db.getAllAsync<Omit<BackupAttachment, 'sha256'> & { storage_key: string }>(
      'SELECT id,note_id,name,mime_type,byte_size,storage_key,created_at FROM local_note_attachments WHERE owner_id=? ORDER BY id LIMIT 5001', ownerId,
    );
    return { id: randomUUID(), createdAt: new Date().toISOString(), tables, files };
  });
}

export async function backupAlreadyImported(db: SQLiteDatabase, ownerId: string, backupId: string, fingerprint: string): Promise<boolean> {
  const previous = await db.getFirstAsync<{ fingerprint: string }>('SELECT fingerprint FROM backup_imports WHERE owner_id=? AND backup_id=?', ownerId, backupId);
  if (previous && previous.fingerprint !== fingerprint) throw new Error('Já foi restaurado um backup com este identificador e conteúdo diferente.');
  return Boolean(previous);
}

export async function planBackupRestore(data: BackupData) {
  validateBackupData(data);
  const maps = new Map<string, Map<string, string>>();
  function map(table: string, original: string): string {
    let ids = maps.get(table);
    if (!ids) { ids = new Map(); maps.set(table, ids); }
    if (!ids.has(original)) ids.set(original, randomUUID());
    return ids.get(original)!;
  }
  for (const table of BACKUP_TABLES) for (const row of data.tables[table]) map(table, String(row.id));
  for (const row of data.tables.task_series) map('roots', String(row.root_id));
  for (const row of data.tables.tasks) {
    if (row.recurrence_root_id && row.occurrence_date) maps.get('tasks')!.set(String(row.id), await occurrenceId(map('roots', String(row.recurrence_root_id)), String(row.occurrence_date)));
  }
  for (const asset of data.attachments) map('attachments', asset.id);
  function rewriteDocument(json: string): string {
    const document = readNoteDocument(json);
    function visit(blocks: NoteBlock[]) {
      for (const block of blocks) {
        if (block.type === 'imageAttachment' || block.type === 'fileAttachment') block.props = { ...block.props, attachmentId: map('attachments', block.props.attachmentId) };
        for (const part of noteInlineContents(block).flat()) {
          if (part.type === 'link') { const id = internalNoteId(part.href); if (id) part.href = noteLink(map('subject_notes', id)); }
        }
        visit(block.children);
      }
    }
    visit(document.blocks);
    return JSON.stringify(document);
  }
  const tables = {} as BackupData['tables'];
  for (const table of BACKUP_TABLES) tables[table] = data.tables[table].map((source) => {
    const row: BackupRow = { ...source, id: map(table, String(source.id)) };
    const refs: Record<string, string> = { subject_id: 'subjects', task_id: 'tasks', series_id: 'task_series', note_id: 'subject_notes', label_id: 'note_labels', parent_note_id: 'subject_notes', root_id: 'roots', recurrence_root_id: 'roots' };
    for (const [column, target] of Object.entries(refs)) if (typeof source[column] === 'string') row[column] = map(target, source[column]);
    if (typeof source.document_json === 'string') row.document_json = rewriteDocument(source.document_json);
    return row;
  });
  const attachments = data.attachments.map((asset) => ({ ...asset, sourceId: asset.id,
    id: map('attachments', asset.id), note_id: map('subject_notes', asset.note_id), storage_key: attachmentStorageKey(map('attachments', asset.id), asset.name) }));
  return { tables, attachments };
}
export type BackupRestorePlan = Awaited<ReturnType<typeof planBackupRestore>>;

export async function commitBackupRestore(db: SQLiteDatabase, ownerId: string, data: BackupData, fingerprint: string, plan: BackupRestorePlan): Promise<void> {
  await localTransaction(db, async () => {
    if (await backupAlreadyImported(db, ownerId, data.id, fingerprint)) throw new Error('Este backup já foi restaurado neste perfil.');
    const restoredAt = new Date().toISOString();
    for (const table of BACKUP_TABLES) {
      const columns = BACKUP_COLUMNS[table];
      // Keep parameter counts below SQLite's conservative 999-variable limit,
      // while avoiding one native round trip for every restored row.
      for (let offset = 0; offset < plan.tables[table].length; offset += 25) {
        const batch = plan.tables[table].slice(offset, offset + 25);
        await db.runAsync(`INSERT INTO ${table} (${columns.join(',')},owner_id,sync_version) VALUES ${batch.map(() => `(${columns.map(() => '?').join(',')},?,1)`).join(',')}`,
          ...batch.flatMap((row) => [...columns.map((column) => row[column]), ownerId]));
        await db.runAsync(`INSERT INTO sync_queue(entity_type,entity_id,owner_id,version,queued_at) VALUES ${batch.map(() => '(?,?,?,1,?)').join(',')}`,
          ...batch.flatMap((row) => [table, String(row.id), ownerId, restoredAt]));
      }
    }
    for (let offset = 0; offset < plan.attachments.length; offset += 25) {
      const batch = plan.attachments.slice(offset, offset + 25);
      await db.runAsync(`INSERT INTO local_note_attachments (id,owner_id,note_id,name,mime_type,byte_size,storage_key,created_at,backed_up_at) VALUES ${batch.map(() => '(?,?,?,?,?,?,?,?,?)').join(',')}`,
        ...batch.flatMap((file) => [file.id, ownerId, file.note_id, file.name, file.mime_type, file.byte_size, file.storage_key, file.created_at, restoredAt]));
    }
    await db.runAsync('INSERT INTO backup_imports(owner_id,backup_id,fingerprint,imported_at) VALUES(?,?,?,?)', ownerId, data.id, fingerprint, new Date().toISOString());
  });
}

export async function confirmBackupSaved(db: SQLiteDatabase, ownerId: string, attachmentIds: string[]): Promise<void> {
  await localTransaction(db, async () => {
    for (const id of attachmentIds) await db.runAsync('UPDATE local_note_attachments SET backed_up_at=? WHERE id=? AND owner_id=?', new Date().toISOString(), id, ownerId);
  });
}
