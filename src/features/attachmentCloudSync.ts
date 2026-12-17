import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import type { Database } from '@/data/database.types';
import { pendingAttachmentUploads, cacheAttachmentMetadata, markAttachmentTransferred, attachmentCacheComplete,
  validateRemoteAttachment, type RemoteAttachment } from '@/data/attachmentTransfers';
import { getNoteAttachment } from '@/data/noteAttachments';
import { MAX_FILE_BYTES } from '@/types/noteAttachments';
import { attachmentTransferIO } from './attachmentTransferIO';
import type { AttachmentTransferIO } from './attachmentTransferIO.types';

export const ATTACHMENT_BUCKET = 'note-attachments';
const columns = 'id,user_id,note_id,name,mime_type,byte_size,sha256,created_at';

export async function attachmentHash(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes)))
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function blobBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (blob.size > MAX_FILE_BYTES) throw new Error('O anexo recebido ultrapassa 25 MB.');
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  // React Native's Blob does not expose arrayBuffer on all supported versions.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o anexo recebido.'));
    reader.onload = () => {
      try {
        const encoded = String(reader.result).split(',')[1];
        resolve(Uint8Array.from(atob(encoded), (value) => value.charCodeAt(0)));
      } catch (error) { reject(error); }
    };
    reader.readAsDataURL(blob);
  });
}

async function verify(bytes: Uint8Array<ArrayBuffer>, row: RemoteAttachment) {
  if (bytes.byteLength !== row.byte_size || await attachmentHash(bytes) !== row.sha256) {
    throw new Error(`O arquivo ${row.name} não passou na conferência de integridade. Tente sincronizar novamente.`);
  }
}

export async function synchronizeAttachmentFiles(db: SQLiteDatabase, ownerId: string, client: SupabaseClient<Database>,
  io: AttachmentTransferIO = attachmentTransferIO, check = () => {}) {
  if (ownerId.startsWith('guest:')) return;
  async function checkSession() {
    check();
    const { data, error } = await client.auth.getSession();
    if (error || data.session?.user.id !== ownerId) throw new Error('A sessão mudou. Entre novamente para sincronizar os anexos.');
  }
  async function download(row: RemoteAttachment) {
    await checkSession();
    const response = await client.storage.from(ATTACHMENT_BUCKET).download(`${ownerId}/${row.id}`);
    if (response.error) throw new Error(`Não foi possível baixar ${row.name}. O envio pode estar pendente em outro aparelho. Tente sincronizar novamente.`);
    const bytes = await blobBytes(response.data);
    await verify(bytes, row);
    check();
    return bytes;
  }
  let cursor = '';
  while (true) {
    check();
    const rows = await pendingAttachmentUploads(db, ownerId, cursor);
    if (!rows.length) break;
    for (const local of rows) {
      await checkSession();
      const bytes = await io.read(local.storage_key);
      const sha256 = await attachmentHash(bytes);
      const row: RemoteAttachment = { id: local.id, user_id: ownerId, note_id: local.note_id, name: local.name,
        mime_type: local.mime_type, byte_size: local.byte_size, sha256, created_at: local.created_at };
      validateRemoteAttachment(row, ownerId);
      if (bytes.length !== row.byte_size || (local.sha256 && local.sha256 !== sha256)) {
        throw new Error(`A cópia local de ${row.name} está incompleta ou foi alterada. Seus dados foram preservados.`);
      }
      const metadata = await client.from('note_attachments').upsert(row, { onConflict: 'id' }).select(columns).single();
      if (metadata.error) throw new Error(`Não foi possível sincronizar os dados de ${row.name}. Tente novamente.`);
      const upload = await client.storage.from(ATTACHMENT_BUCKET).upload(`${ownerId}/${row.id}`, bytes.buffer,
        { upsert: false, contentType: 'application/octet-stream', cacheControl: '3600' });
      if (upload.error && !['409','Duplicate'].includes(String(upload.error.statusCode)) && !/already exists/i.test(upload.error.message)) {
        throw new Error(`Não foi possível enviar ${row.name}. A cópia local foi mantida para uma nova tentativa.`);
      }
      // Covers both a completed upload and a retry after the server accepted it
      // but the app lost the acknowledgment. Never overwrite an existing object.
      await download(row);
      check();
      await markAttachmentTransferred(db, ownerId, row.id, sha256);
    }
    cursor = rows[rows.length - 1].id;
  }
  cursor = '';
  while (true) {
    await checkSession();
    let query = client.from('note_attachments').select(columns).eq('user_id', ownerId)
      .order('id', { ascending: true }).limit(100);
    if (cursor) query = query.gt('id', cursor);
    const result = await query;
    if (result.error) throw new Error('Não foi possível consultar os anexos da sua conta. Tente sincronizar novamente.');
    if (!result.data?.length) break;
    for (const row of result.data) {
      validateRemoteAttachment(row, ownerId);
      if (row.id <= cursor) throw new Error('A nuvem retornou uma página de anexos inválida.');
      check();
      await cacheAttachmentMetadata(db, ownerId, row);
      const local = await getNoteAttachment(db, ownerId, row.id);
      let valid = false;
      try {
        valid = await attachmentCacheComplete(db, ownerId, row.id) && await io.size(local.storageKey) === row.byte_size;
      } catch { /* Missing or truncated cache is recoverable. */ }
      if (!valid) {
        const bytes = await download(row);
        check();
        await io.write(local.storageKey, bytes, row.mime_type);
        await verify(await io.read(local.storageKey), row);
      }
      check();
      await markAttachmentTransferred(db, ownerId, row.id, row.sha256);
      cursor = row.id;
    }
  }
}
