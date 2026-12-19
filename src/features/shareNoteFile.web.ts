import { backupIO } from './backupFiles';

export async function shareNoteFile(key: string, name: string, isCurrent: () => boolean = () => true) {
  if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
  await backupIO.save(key, name);
}
