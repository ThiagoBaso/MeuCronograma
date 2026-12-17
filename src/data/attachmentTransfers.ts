import type { SQLiteDatabase } from 'expo-sqlite';
import type { Database } from './database.types';
import { localTransaction } from './localTransaction';
import { attachmentStorageKey, validateAttachment } from '@/types/noteAttachments';

export type RemoteAttachment = Database['public']['Tables']['note_attachments']['Row'];
export type AttachmentTransfer = RemoteAttachment & { storage_key: string; uploaded_at: string | null; local_available: number };

export async function pendingAttachmentUploads(db: SQLiteDatabase, ownerId: string, after: string) {
  return db.getAllAsync<AttachmentTransfer>(`SELECT *,owner_id AS user_id FROM local_note_attachments
    WHERE owner_id=? AND id>? AND local_available=1 AND uploaded_at IS NULL ORDER BY id LIMIT 100`, ownerId, after);
}

export function validateRemoteAttachment(row: RemoteAttachment, ownerId: string): void {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (row.user_id !== ownerId || !uuid.test(row.id) || !uuid.test(row.note_id)
    || !/^[a-f0-9]{64}$/.test(row.sha256) || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))
    || typeof row.name !== 'string' || typeof row.mime_type !== 'string' || !row.mime_type || row.mime_type.length > 255) {
    throw new Error('Os metadados do anexo recebidos da nuvem são inválidos.');
  }
  validateAttachment(row.name, row.mime_type, row.byte_size, 'file');
}

export async function cacheAttachmentMetadata(db: SQLiteDatabase, ownerId: string, row: RemoteAttachment) {
  validateRemoteAttachment(row, ownerId);
  await localTransaction(db, async () => {
    const previous = await db.getFirstAsync<AttachmentTransfer>(
      'SELECT *,owner_id AS user_id FROM local_note_attachments WHERE id=?', row.id);
    if (previous) {
      if (previous.user_id !== ownerId || previous.note_id !== row.note_id || previous.name !== row.name
        || previous.mime_type !== row.mime_type || previous.byte_size !== row.byte_size
        || (previous.sha256 && previous.sha256 !== row.sha256)) throw new Error('O anexo da nuvem diverge da cópia local.');
      await db.runAsync('UPDATE local_note_attachments SET sha256=? WHERE id=? AND owner_id=?', row.sha256, row.id, ownerId);
      return;
    }
    const note = await db.getFirstAsync<{ id: string }>('SELECT id FROM subject_notes WHERE id=? AND owner_id=?', row.note_id, ownerId);
    if (!note) throw new Error('Sincronize a anotação antes de baixar seus anexos.');
    await db.runAsync(`INSERT INTO local_note_attachments
      (id,owner_id,note_id,name,mime_type,byte_size,storage_key,created_at,sha256,local_available)
      VALUES (?,?,?,?,?,?,?,?,?,0)`, row.id, ownerId, row.note_id, row.name, row.mime_type, row.byte_size,
    attachmentStorageKey(row.id, row.name), row.created_at, row.sha256);
  });
}

export async function markAttachmentTransferred(db: SQLiteDatabase, ownerId: string, id: string, sha256: string) {
  await localTransaction(db, () => db.runAsync(`UPDATE local_note_attachments SET sha256=?,uploaded_at=?,local_available=1
    WHERE id=? AND owner_id=? AND (sha256 IS NULL OR sha256=?)`, sha256, new Date().toISOString(), id, ownerId, sha256));
}

export async function attachmentCacheComplete(db: SQLiteDatabase, ownerId: string, id: string) {
  return Boolean(await db.getFirstAsync(`SELECT id FROM local_note_attachments
    WHERE owner_id=? AND id=? AND uploaded_at IS NOT NULL AND local_available=1`, ownerId, id));
}

export async function attachmentTransferStatus(db: SQLiteDatabase, ownerId: string) {
  const row = await db.getFirstAsync<{ pending: number; total: number }>(`SELECT count(*) AS total,
    coalesce(sum(CASE WHEN uploaded_at IS NULL OR local_available=0 THEN 1 ELSE 0 END),0) AS pending
    FROM local_note_attachments WHERE owner_id=?`, ownerId);
  return row ?? { pending: 0, total: 0 };
}
