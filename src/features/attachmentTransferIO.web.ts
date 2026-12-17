import { readBlob, persistAttachment, removeImportedAttachment } from './noteAttachmentFiles.web';
import type { AttachmentTransferIO } from './attachmentTransferIO.types';

export const attachmentTransferIO: AttachmentTransferIO = {
  async size(key) { try { return (await readBlob(key)).size; } catch { return null; } },
  async read(key) { return new Uint8Array(await (await readBlob(key)).arrayBuffer()); },
  async write(key, bytes, mimeType) {
    // Only verified cloud bytes reach this cache. A failed replacement remains
    // pending in SQLite and can be downloaded again.
    await removeImportedAttachment(key);
    await persistAttachment(key, { name: key, mimeType, size: bytes.byteLength, blob: new Blob([bytes], { type: mimeType }) });
  },
};
