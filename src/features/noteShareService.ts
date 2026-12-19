import type { SQLiteDatabase } from 'expo-sqlite';
import { captureNotePackage, commitNoteImport, prepareNoteImport, validateNotePackage } from '@/data/notePackage';
import { MAX_BACKUP_BYTES, type BackupData } from '@/data/backupFormat';
import { backupIO } from './backupFiles';
import type { BackupIO } from './backupFiles.types';
import { readBackupArchive, silentBackupJob, writeBackupArchive } from './backupArchive';
import { notePdfImageIds, renderNotePdfHtml } from './notePdf';
import { sharePdf } from './sharePdf';

export async function createNotePackage(db: SQLiteDatabase, ownerId: string, noteId: string, includeChildren: boolean, io: BackupIO = backupIO) {
  const snapshot = await captureNotePackage(db, ownerId, noteId, includeChildren);
  const data: BackupData = { id: snapshot.id, createdAt: snapshot.createdAt, tables: snapshot.tables, attachments: [] };
  const sources = new Map<string, string>();
  let total = 0;
  for (const { storage_key, ...file } of snapshot.files) {
    const source = io.attachmentKey(storage_key);
    if (await io.size(source) !== file.byte_size) throw new Error('Um anexo desta anotação não está disponível neste aparelho.');
    total += file.byte_size;
    if (total > MAX_BACKUP_BYTES) throw new Error('O pacote ultrapassa o limite de 512 MB.');
    data.attachments.push({ ...file, sha256: await io.hash(source) });
    sources.set(file.id, source);
  }
  validateNotePackage(data);
  const archive = await writeBackupArchive(io, data, sources, silentBackupJob, 'meucronograma.note');
  return { ...archive, data, name: `MeuCronograma-anotacao-${snapshot.id.slice(0, 8)}.zip`, dispose: () => io.dispose(archive.key) };
}

export async function inspectNotePackage(io: BackupIO = backupIO) {
  const selected = await io.pick();
  if (!selected) return null;
  try {
    const archive = await readBackupArchive(io, selected.key, silentBackupJob, 'meucronograma.note');
    try { validateNotePackage(archive.data); }
    catch (error) { await archive.dispose(); throw error; }
    return { ...archive, io, dispose: async () => { await archive.dispose(); await io.dispose(selected.key); } };
  } catch (error) { await io.dispose(selected.key).catch(() => undefined); throw error; }
}
export type InspectedNotePackage = NonNullable<Awaited<ReturnType<typeof inspectNotePackage>>>;

export async function exportNotePdf(db: SQLiteDatabase, ownerId: string, noteId: string, includeChildren: boolean, io: BackupIO = backupIO, isCurrent: () => boolean = () => true) {
  const snapshot = await captureNotePackage(db, ownerId, noteId, includeChildren);
  const sources = new Map<string, string>();
  const data: BackupData = { id: snapshot.id, createdAt: snapshot.createdAt, tables: snapshot.tables, attachments: [] };
  const imageIds = notePdfImageIds(data);
  for (const { storage_key, ...file } of snapshot.files) {
    data.attachments.push({ ...file, sha256: '0'.repeat(64) });
    if (imageIds.has(file.id)) {
      const key = io.attachmentKey(storage_key);
      if (await io.size(key) !== file.byte_size) throw new Error('Uma imagem não está disponível neste aparelho.');
      sources.set(file.id, key);
    }
  }
  const html = await renderNotePdfHtml(data, sources, io);
  if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
  await sharePdf(html, isCurrent);
}

export async function importNotePackage(db: SQLiteDatabase, ownerId: string, subjectId: string, archive: InspectedNotePackage, isCurrent: () => boolean = () => true) {
  const plan = await prepareNoteImport(archive.data);
  const copied: string[] = [];
  let committed = false;
  try {
    for (const file of plan.attachments) {
      if (!isCurrent()) throw new Error('A conta mudou durante a importação.');
      const source = archive.assets.get(file.sourceId);
      if (!source) throw new Error('O pacote está incompleto.');
      await archive.io.copyAttachment(source, file.storage_key, file.mime_type);
      copied.push(file.storage_key);
      const dest = archive.io.attachmentKey(file.storage_key);
      if (await archive.io.size(dest) !== file.byte_size || await archive.io.hash(dest) !== file.sha256) throw new Error('Não foi possível conferir o anexo importado.');
    }
    const id = await commitNoteImport(db, ownerId, subjectId, plan, isCurrent);
    committed = true;
    return id;
  } finally {
    if (!committed) for (const key of copied) await archive.io.removeAttachment(key).catch(() => undefined);
  }
}
