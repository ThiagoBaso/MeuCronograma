import { randomUUID } from 'expo-crypto';
import { assertAttachmentStorageKey } from '@/types/noteAttachments';
import { MAX_BACKUP_BYTES } from '@/data/backupFormat';
import { readBlob, persistAttachment, removeImportedAttachment } from './noteAttachmentFiles.web';
import type { BackupIO } from './backupFiles.types';

const files = new Map<string, Blob>();
async function blob(key: string): Promise<Blob> {
  if (key.startsWith('attachment:')) return readBlob(key.slice(11));
  const result = files.get(key);
  if (!result) throw new Error('O arquivo temporário não está mais disponível. Selecione o backup novamente.');
  return result;
}
export const backupIO: BackupIO = {
  async create() {
    const key = randomUUID();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    return { key, async write(data) { chunks.push(new Uint8Array(data)); },
      async close() { files.set(key, new Blob(chunks, { type: 'application/octet-stream' })); chunks.length = 0; },
      async abort() { chunks.length = 0; files.delete(key); } };
  },
  async *read(key) {
    const file = await blob(key);
    for (let offset = 0; offset < file.size; offset += 16384) yield new Uint8Array(await file.slice(offset, offset + 16384).arrayBuffer());
  },
  async size(key) { return (await blob(key)).size; },
  async hash(key) {
    const result = await crypto.subtle.digest('SHA-256', await (await blob(key)).arrayBuffer());
    return [...new Uint8Array(result)].map((byte) => byte.toString(16).padStart(2,'0')).join('');
  },
  attachmentKey(key) { assertAttachmentStorageKey(key); return `attachment:${key}`; },
  async copyAttachment(source, storageKey, mimeType) {
    const file = await blob(source);
    const type = mimeType ?? file.type;
    await persistAttachment(storageKey, { name: storageKey, mimeType: type, size: file.size, blob: new Blob([file], { type }) });
  },
  removeAttachment: removeImportedAttachment,
  async dispose(key) { files.delete(key); },
  pick() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = '.zip,application/zip'; input.style.display = 'none';
      input.setAttribute('aria-label','Selecionar backup'); document.body.appendChild(input);
      input.addEventListener('cancel', () => { input.remove(); resolve(null); }, { once: true });
      input.addEventListener('change', () => {
        const file = input.files?.[0]; input.remove();
        if (!file) { resolve(null); return; }
        if (file.size > MAX_BACKUP_BYTES) { reject(new Error('Escolha um backup de até 512 MB.')); return; }
        const key = randomUUID(); files.set(key, file); resolve({ key, name: file.name });
      }, { once: true });
      input.click();
    });
  },
  async save(key, name) {
    const url = URL.createObjectURL(await blob(key));
    const link = document.createElement('a'); link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'confirm';
  },
};
