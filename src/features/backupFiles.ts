import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { getDocumentAsync } from 'expo-document-picker';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import { assertAttachmentStorageKey } from '@/types/noteAttachments';
import { MAX_BACKUP_BYTES } from '@/data/backupFormat';
import { removeImportedAttachment } from './noteAttachmentFiles';
import type { BackupIO } from './backupFiles.types';

const temporary = new Set<string>();
function createFile(label: string): File {
  if (!/^[a-zA-Z0-9_.-]{1,120}$/.test(label)) throw new Error('Nome de backup inválido.');
  const folder = new Directory(Paths.cache, 'local-backups');
  folder.create({ idempotent: true, intermediates: true });
  const file = new File(folder, `${randomUUID()}-${label}`);
  temporary.add(file.uri);
  return file;
}
function attachmentKey(key: string): string {
  assertAttachmentStorageKey(key);
  return new File(Paths.document, 'note-attachments', key).uri;
}
export const backupIO: BackupIO = {
  async create(label) {
    const file = createFile(label);
    file.create();
    const handle = file.open(FileMode.WriteOnly);
    let closed = false;
    const close = async () => { if (!closed) { closed = true; handle.close(); } };
    return { key: file.uri, write: (data) => handle.writeBytes(data), close,
      abort: async () => { await close(); await backupIO.dispose(file.uri); } };
  },
  async *read(key) {
    const file = new File(key);
    if (!file.exists) throw new Error('Um dos arquivos do backup não está disponível neste aparelho.');
    const handle = file.open(FileMode.ReadOnly);
    try { while (true) { const chunk = await handle.readBytes(16384); if (chunk.length === 0) break; yield chunk; } }
    finally { handle.close(); }
  },
  async size(key) { const file = new File(key); if (!file.exists) throw new Error('Arquivo não encontrado neste aparelho.'); return file.size; },
  async hash(key) { return (await new File(key).digest('SHA-256')).toLowerCase(); },
  attachmentKey,
  async copyAttachment(source, key) {
    const target = new File(attachmentKey(key));
    if (target.exists) throw new Error('Já existe um arquivo com o identificador restaurado. Tente novamente.');
    new Directory(Paths.document, 'note-attachments').create({ idempotent: true, intermediates: true });
    try { await new File(source).copy(target); }
    catch (error) { if (target.exists) target.delete(); throw error; }
  },
  removeAttachment: removeImportedAttachment,
  async dispose(key) {
    if (temporary.has(key)) {
      const file = new File(key);
      if (file.exists) file.delete();
      temporary.delete(key);
    }
  },
  async pick() {
    const result = await getDocumentAsync({ type: ['application/zip','application/x-zip-compressed','application/octet-stream'],
      copyToCacheDirectory: Platform.OS !== 'android', multiple: false });
    if (result.canceled) return null;
    const selected = result.assets[0];
    const source = new File(selected.uri);
    if (!source.exists || source.size > MAX_BACKUP_BYTES) throw new Error('Escolha um backup de até 512 MB disponível neste aparelho.');
    const copy = createFile('selected.zip');
    try { await source.copy(copy); return { key: copy.uri, name: selected.name }; }
    catch (error) { await backupIO.dispose(copy.uri); throw error; }
  },
  async save(key, name) {
    if (Platform.OS === 'android') {
      let directory: Directory;
      try { directory = await Directory.pickDirectoryAsync(); }
      catch (error) { if (/cancel/i.test(String(error))) return 'cancelled'; throw error; }
      const target = directory.createFile(name, 'application/zip');
      const handle = target.open(FileMode.WriteOnly);
      try { for await (const chunk of backupIO.read(key)) await handle.writeBytes(chunk); }
      finally { handle.close(); }
      if (target.size !== new File(key).size || await target.digest('SHA-256') !== await new File(key).digest('SHA-256')) {
        throw new Error('Não foi possível confirmar a cópia do backup. Salve novamente em outra pasta.');
      }
      return 'saved';
    }
    if (!await isAvailableAsync()) throw new Error('Não foi possível abrir o compartilhamento de arquivos neste aparelho.');
    await shareAsync(key, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: 'Salvar backup do MeuCronograma' });
    return 'confirm';
  },
};
