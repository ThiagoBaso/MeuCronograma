import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { assertAttachmentStorageKey } from '@/types/noteAttachments';
import type { AttachmentTransferIO } from './attachmentTransferIO.types';

export const attachmentTransferIO: AttachmentTransferIO = {
  async size(key) {
    assertAttachmentStorageKey(key);
    const file = new File(Paths.document, 'note-attachments', key);
    return file.exists ? file.size : null;
  },
  async read(key) {
    assertAttachmentStorageKey(key);
    const file = new File(Paths.document, 'note-attachments', key);
    if (!file.exists) throw new Error('A cópia local do anexo não está disponível. Conecte-se para recuperá-la.');
    return file.bytes();
  },
  async write(key, bytes) {
    assertAttachmentStorageKey(key);
    const folder = new Directory(Paths.document, 'note-attachments');
    folder.create({ idempotent: true, intermediates: true });
    const temporary = new File(folder, `${randomUUID()}.tmp`);
    const destination = new File(folder, key);
    let moved = false;
    try {
      temporary.write(bytes);
      if (destination.exists) destination.delete();
      temporary.move(destination);
      moved = true;
    } finally {
      // File.move changes the instance URI to the destination. After success,
      // deleting "temporary" would delete the newly downloaded cache itself.
      if (!moved && temporary.exists) temporary.delete();
    }
  },
};
