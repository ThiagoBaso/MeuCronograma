/// <reference types="node" />
import { createHash } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readBackupArchive, writeBackupArchive } from './backupArchive';
import { memoryBackupIO } from './testing/memoryBackupIO';
import { BACKUP_TABLES } from '@/data/syncTables';
import { BACKUP_COLUMNS, validateBackupData, type BackupData } from '@/data/backupFormat';

jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (_algorithm: string, text: string) => require('node:crypto').createHash('sha256').update(text).digest('hex') }));

async function fixture(size = 3) {
  const store = memoryBackupIO();
  const tables = {} as BackupData['tables'];
  for (const table of BACKUP_TABLES) tables[table] = [];
  const make = (table: keyof typeof tables, values: Record<string, string | number | null>) => Object.fromEntries(BACKUP_COLUMNS[table].map((column) => [column, column in values ? values[column] : null]));
  tables.subjects.push(make('subjects', { id: 'subject', name: 'Biologia', kind: 'academic', color_id: 'green', updated_at: '2026-12-16' }));
  tables.subject_notes.push(make('subject_notes', { id: 'note', subject_id: 'subject', title: 'Aula', content: '', created_at: '2026-12-16', updated_at: '2026-12-16' }));
  const bytes = new Uint8Array(size).fill(123);
  const data: BackupData = { id: 'backup', createdAt: '2026-12-16T12:00:00Z', tables,
    attachments: [{ id: 'asset', note_id: 'note', name: 'Aula.pdf', mime_type: 'application/pdf', byte_size: size, created_at: '2026-12-16',
      sha256: createHash('sha256').update(bytes).digest('hex') }] };
  store.asset('asset.pdf', bytes);
  const backup = await writeBackupArchive(store.io, data, new Map([['asset', store.io.attachmentKey('asset.pdf')]]));
  return { store, data, backup, entries: unzipSync(store.files.get(backup.key)!) };
}

it('rejects a changed attachment even inside a well-formed ZIP and cleans all staged files', async () => {
  const { store, entries } = await fixture();
  entries['attachments/asset'][0] ^= 1;
  const source = store.source(zipSync(entries));
  const before = [...store.files.keys()].sort();
  await expect(readBackupArchive(store.io, source)).rejects.toThrow('corrompido');
  expect([...store.files.keys()].sort()).toEqual(before);
});

it('exports and reads an open-ended recurring routine', async () => {
  const { store, data } = await fixture();
  data.tables.task_series.push({ id: 'series', root_id: 'root', subject_id: null, title: 'Rotina diária', description: '',
    color_id: 'blue', custom_color: null, due_time: null, frequency: 'daily', weekdays_mask: 0,
    start_date: '2026-12-22', end_date: null, anchor_date: '2026-12-22', missed_policy: 'carry',
    updated_at: '2026-12-22T12:00:00Z', deleted_at: null, reminder_minutes: null });
  const archive = await writeBackupArchive(store.io, data, new Map([['asset', store.io.attachmentKey('asset.pdf')]]));
  const restored = await readBackupArchive(store.io, archive.key);
  expect(restored.data.tables.task_series[0].end_date).toBeNull();
  expect(restored.data.tables.task_series[0].title).toBe('Rotina diária');
});

it('accepts a verified backup from before labels existed', async () => {
  const { store, entries } = await fixture();
  const envelope = JSON.parse(strFromU8(entries['manifest.json']));
  delete envelope.data.tables.note_labels;
  delete envelope.data.tables.note_label_links;
  envelope.sha256 = createHash('sha256').update(JSON.stringify(envelope.data)).digest('hex');
  entries['manifest.json'] = strToU8(JSON.stringify(envelope));
  const backup = await readBackupArchive(store.io, store.source(zipSync(entries)));
  expect(backup.data.tables.note_labels).toEqual([]);
  expect(backup.data.tables.note_label_links).toEqual([]);
  await backup.dispose();
});

it('accepts a verified backup from before reminders existed', async () => {
  const { store, entries } = await fixture();
  const envelope = JSON.parse(strFromU8(entries['manifest.json']));
  envelope.data.tables.tasks.push({ id: 'task', subject_id: null, title: 'Antiga', description: '', due_date: null,
    due_time: null, color_id: 'blue', completed: 0, updated_at: '2026-12-16', deleted_at: null,
    series_id: null, recurrence_root_id: null, occurrence_date: null, is_override: 0, missed_policy: 'carry', completed_at: null });
  envelope.sha256 = createHash('sha256').update(JSON.stringify(envelope.data)).digest('hex');
  entries['manifest.json'] = strToU8(JSON.stringify(envelope));
  const backup = await readBackupArchive(store.io, store.source(zipSync(entries)));
  expect(backup.data.tables.tasks[0].reminder_minutes).toBeNull();
  await backup.dispose();
});

it('rejects corrupted metadata before restoring files', async () => {
  const { store, entries } = await fixture();
  const envelope = JSON.parse(strFromU8(entries['manifest.json']));
  envelope.data.tables.subject_notes[0].title = 'Conteúdo alterado';
  entries['manifest.json'] = strToU8(JSON.stringify(envelope));
  const before = store.temporary.size;
  await expect(readBackupArchive(store.io, store.source(zipSync(entries)))).rejects.toThrow('corrompido');
  expect(store.temporary.size).toBe(before);
});

it('rejects path traversal entries and a truncated archive without leaving extracted copies', async () => {
  const { store, entries, backup } = await fixture();
  const before = store.temporary.size;
  const traversal = zipSync({ 'manifest.json': entries['manifest.json'], '../overwrite-file': new Uint8Array([1]) });
  await expect(readBackupArchive(store.io, store.source(traversal))).rejects.toThrow('endereço');
  const truncated = store.files.get(backup.key)!.slice(0, -12);
  await expect(readBackupArchive(store.io, store.source(truncated))).rejects.toThrow(/ZIP|corrompido|incompleto/);
  expect(store.temporary.size).toBe(before);
});

it('cleans staged data when an import is canceled while reading an attachment', async () => {
  const { store, backup } = await fixture(8192);
  const before = store.temporary.size;
  let checks = 0;
  await expect(readBackupArchive(store.io, backup.key, { progress() {}, check() { if (++checks > 45) throw new Error('Operação cancelada.'); } })).rejects.toThrow('cancelada');
  expect(store.temporary.size).toBe(before);
});

it('rejects malformed relationships, unsafe identifiers and invalid dates before committing a restore', async () => {
  const { data } = await fixture();
  const date = JSON.parse(JSON.stringify(data)) as BackupData;
  date.tables.subject_notes[0].created_at = 'data inválida';
  expect(() => validateBackupData(date)).toThrow('corrompido');
  const relation = JSON.parse(JSON.stringify(data)) as BackupData;
  relation.tables.subject_notes[0].subject_id = 'not-in-this-backup';
  expect(() => validateBackupData(relation)).toThrow('corrompido');
  const unsafe = JSON.parse(JSON.stringify(data)) as BackupData;
  unsafe.attachments[0].id = '../../another-file';
  expect(() => validateBackupData(unsafe)).toThrow('corrompido');
});
