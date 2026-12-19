import { Directory, File, Paths } from 'expo-file-system';
import { printToFileAsync } from 'expo-print';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

export async function sharePdf(html: string, isCurrent: () => boolean = () => true) {
  if (!await isAvailableAsync()) throw new Error('O compartilhamento de arquivos não está disponível neste aparelho.');
  const result = await printToFileAsync({ html });
  const file = new File(result.uri);
  const folder = new Directory(Paths.cache, 'note-sharing');
  folder.create({ intermediates: true, idempotent: true });
  const named = new File(folder, `MeuCronograma-${Date.now()}.pdf`);
  try {
    await file.copy(named);
    if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
    await shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Compartilhar PDF' });
  } finally { if (named.exists) named.delete(); if (file.exists) file.delete(); }
}
