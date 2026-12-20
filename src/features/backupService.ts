import type { SQLiteDatabase } from 'expo-sqlite';
import { captureBackup, backupAlreadyImported, commitBackupRestore, confirmBackupSaved, planBackupRestore } from '@/data/backups';
import { MAX_BACKUP_BYTES, MAX_BACKUP_FILES, type BackupData } from '@/data/backupFormat';
import { BACKUP_TABLES } from '@/data/syncTables';
import { backupIO } from './backupFiles';
import type { BackupIO } from './backupFiles.types';
import { readBackupArchive, writeBackupArchive, silentBackupJob, type BackupJob } from './backupArchive';

export async function createLocalBackup(db: SQLiteDatabase, ownerId: string, job = silentBackupJob, io: BackupIO = backupIO) {
  job.progress('Preparando os dados…'); job.check();
  const snapshot = await captureBackup(db, ownerId);
  if (snapshot.files.length > MAX_BACKUP_FILES) throw new Error('Este formato permite até 5.000 anexos por backup.');
  const data: BackupData = { id: snapshot.id, createdAt: snapshot.createdAt, tables: snapshot.tables, attachments: [] };
  const sources = new Map<string, string>();
  let total = 0;
  for (let index = 0; index < snapshot.files.length; index++) {
    job.check(); job.progress(`Conferindo arquivos: ${index + 1} de ${snapshot.files.length}`);
    const { storage_key, ...file } = snapshot.files[index];
    const source = io.attachmentKey(storage_key);
    if (await io.size(source) !== file.byte_size) throw new Error(`A cópia local de ${file.name} está incompleta. Nenhum backup completo foi criado.`);
    total += file.byte_size;
    if (total > MAX_BACKUP_BYTES) throw new Error('Os anexos ultrapassam o limite de 512 MB por backup.');
    data.attachments.push({ ...file, sha256: await io.hash(source) }); sources.set(file.id, source);
  }
  const archive = await writeBackupArchive(io, data, sources, job);
  const name = `MeuCronograma-${snapshot.createdAt.replace(/[:.]/g,'-')}-${snapshot.id.slice(0,8)}.zip`;
  return { ...archive, data, name, io, dispose: () => io.dispose(archive.key) };
}
export type CreatedBackup = Awaited<ReturnType<typeof createLocalBackup>>;

export async function saveLocalBackup(db: SQLiteDatabase, ownerId: string, backup: CreatedBackup) {
  const result = await backup.io.save(backup.key, backup.name);
  if (result === 'saved') {
    try { await confirmBackupSaved(db, ownerId, backup.data.attachments.map((asset) => asset.id)); }
    catch { return 'saved-unconfirmed' as const; }
  }
  return result;
}

export async function inspectLocalBackup(job = silentBackupJob, io: BackupIO = backupIO) {
  const selected = await io.pick();
  if (!selected) return null;
  try {
    job.progress('Conferindo o backup…', { cancelable: true });
    const archive = await readBackupArchive(io, selected.key, job);
    return { ...archive, name: selected.name, io,
      dispose: async () => { await archive.dispose(); await io.dispose(selected.key); } };
  } catch (error) { await io.dispose(selected.key).catch(() => undefined); throw error; }
}
export type InspectedBackup = NonNullable<Awaited<ReturnType<typeof inspectLocalBackup>>>;

export async function restoreLocalBackup(db: SQLiteDatabase, ownerId: string, backup: InspectedBackup, job: BackupJob = silentBackupJob) {
  const alreadyImported = await backupAlreadyImported(db, ownerId, backup.data.id, backup.fingerprint);
  job.check();
  if (alreadyImported) return { alreadyImported: true };
  const plan = await planBackupRestore(backup.data);
  const copied: string[] = [];
  let committed = false;
  try {
    for (let index = 0; index < plan.attachments.length; index++) {
      job.check(); job.progress(`Restaurando arquivos: ${index + 1} de ${plan.attachments.length}`);
      const asset = plan.attachments[index];
      const source = backup.assets.get(asset.sourceId);
      if (!source) throw new Error('O backup não contém todos os anexos.');
      await backup.io.copyAttachment(source, asset.storage_key, asset.mime_type); copied.push(asset.storage_key);
      const copiedFile = backup.io.attachmentKey(asset.storage_key);
      if (await backup.io.size(copiedFile) !== asset.byte_size || await backup.io.hash(copiedFile) !== asset.sha256) throw new Error('Uma cópia restaurada não passou na conferência. Seus dados anteriores foram preservados.');
    }
    job.check(); job.progress('Gravando os dados restaurados…', { cancelable: false });
    await commitBackupRestore(db, ownerId, backup.data, backup.fingerprint, plan); committed = true;
    return { alreadyImported: false };
  } finally {
    if (!committed) for (const key of copied) await backup.io.removeAttachment(key).catch(() => undefined);
  }
}

export function backupSummary(data: BackupData) {
  return { disciplines: data.tables.subjects.filter((row) => !row.deleted_at).length,
    activities: data.tables.tasks.filter((row) => !row.deleted_at).length,
    notes: data.tables.subject_notes.filter((row) => !row.deleted_at).length,
    trash: data.tables.subject_notes.filter((row) => row.deleted_at).length,
    versions: data.tables.subject_note_versions.length, attachments: data.attachments.length,
    records: BACKUP_TABLES.reduce((sum, table) => sum + data.tables[table].length, 0) };
}
