import type { SQLiteDatabase } from 'expo-sqlite';
import { localTransaction } from './localTransaction';
import { assertAttachmentStorageKey, validateAttachment, type AttachmentDescriptor } from '@/types/noteAttachments';

export type LocalNoteAttachment = AttachmentDescriptor & { noteId: string; storageKey: string };

export async function registerNoteAttachment(db: SQLiteDatabase, ownerId: string, attachment: LocalNoteAttachment): Promise<void> {
  assertAttachmentStorageKey(attachment.storageKey);
  validateAttachment(attachment.name, attachment.mimeType, attachment.size, 'file');
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(attachment.id)) throw new Error('O identificador do anexo não é válido.');
  await localTransaction(db, async () => {
    const note = await db.getFirstAsync<{ id: string }>(
      `SELECT n.id FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
       WHERE n.id=? AND n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL`, attachment.noteId, ownerId,
    );
    if (!note) throw new Error('Esta anotação não está disponível nesta conta.');
    await db.runAsync(
      `INSERT INTO local_note_attachments (id,owner_id,note_id,name,mime_type,byte_size,storage_key,created_at)
       VALUES (?,?,?,?,?,?,?,?)`, attachment.id, ownerId, attachment.noteId, attachment.name, attachment.mimeType,
      attachment.size, attachment.storageKey, new Date().toISOString(),
    );
  });
}

export async function getNoteAttachment(db: SQLiteDatabase, ownerId: string, id: string): Promise<LocalNoteAttachment> {
  const row = await db.getFirstAsync<{ id: string; note_id: string; name: string; mime_type: string; byte_size: number; storage_key: string }>(
    'SELECT * FROM local_note_attachments WHERE id=? AND owner_id=?', id, ownerId,
  );
  if (!row) throw new Error('Este arquivo não está disponível neste aparelho.');
  assertAttachmentStorageKey(row.storage_key);
  return { id: row.id, noteId: row.note_id, name: row.name, mimeType: row.mime_type, size: row.byte_size, storageKey: row.storage_key };
}

export async function hasLocalNoteAttachments(db: SQLiteDatabase, ownerId: string): Promise<boolean> {
  return Boolean(await db.getFirstAsync<{ id: string }>('SELECT id FROM local_note_attachments WHERE owner_id=? LIMIT 1', ownerId));
}

export async function assertNoUnsyncedAttachments(db: SQLiteDatabase, ownerId: string): Promise<void> {
  if (await db.getFirstAsync<{ id: string }>('SELECT id FROM local_note_attachments WHERE owner_id=? AND local_available=1 AND uploaded_at IS NULL AND backed_up_at IS NULL LIMIT 1', ownerId)) {
    throw new Error('Há anexos salvos apenas neste aparelho e sem backup confirmado. Crie e salve um backup completo em Configurações antes de sair da conta.');
  }
}

export async function ownerAttachmentKeys(db: SQLiteDatabase, ownerId: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ storage_key: string }>('SELECT storage_key FROM local_note_attachments WHERE owner_id=?', ownerId);
  return rows.map((row) => row.storage_key);
}
