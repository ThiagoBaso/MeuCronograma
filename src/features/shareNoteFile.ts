import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

export async function shareNoteFile(key: string, name: string, isCurrent: () => boolean = () => true) {
  if (!await isAvailableAsync()) throw new Error('O compartilhamento de arquivos não está disponível neste aparelho.');
  const folder = new Directory(Paths.cache, 'note-sharing');
  folder.create({ intermediates: true, idempotent: true });
  const target = new File(folder, name);
  if (target.exists) target.delete();
  try {
    await new File(key).copy(target);
    if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
    await shareAsync(target.uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: 'Compartilhar anotação' });
  } finally { if (target.exists) target.delete(); }
}
