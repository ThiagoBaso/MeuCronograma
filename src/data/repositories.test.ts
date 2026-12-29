/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { noteDraftKey, readNoteDraft, writeNoteDraft } from './noteDrafts';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrateDatabase } from './database';
import { loadDemoData } from './demoData';
import { refreshRecurringTasks, saveRecurringTask, stopRecurringTask, occurrenceId } from './recurringTasks';
import type { RecurrenceRule } from '@/types/domain';
import { internalNoteId, isNoteLink, noteLink, noteHeadings, linkedNoteIds, noteBlockText, noteDocumentText, readNoteDocument, textNoteDocument, type NoteDocument } from '@/types/noteDocument';
import { synchronizeAccount } from './sync';
import { createRemoteStore } from './testing/remoteStore';
import { addThemeColorChoice, deleteCustomTheme, listCustomThemes, readAppearance, readThemeColorChoices, saveCustomTheme, writeAppearance } from './customThemes';
import { DARK_COLORS } from '@/types/appearance';
import { deleteTaskNote, listRoutineNotes, listTaskNotes, saveTaskNote } from './taskNotes';
import { appendIncomingNoteReference, deleteSubjectNote, getSubjectNote, listSubjectNotes, saveSubjectNote, listNoteLinkTargets, noteAncestors, noteChildren,
  setSubjectNoteFavorite, listNotebookNotes, filterNotebookNotes, listNoteBacklinks, listTrashedNotes, restoreTrashedNote } from './subjectNotes';
import { checkpointSubjectNote, getNoteVersion, listNoteVersions, restoreNoteVersion } from './noteVersions';
import { getNoteAttachment, registerNoteAttachment, hasLocalNoteAttachments } from './noteAttachments';
import { noteAttachmentIds } from '@/types/noteDocument';
import { attachmentMimeType, assertAttachmentStorageKey, MAX_FILE_BYTES, MAX_IMAGE_BYTES, validateAttachment } from '@/types/noteAttachments';
import { captureBackup, backupAlreadyImported, confirmBackupSaved } from './backups';
import { saveLabel, deleteLabel, setNoteLabel, listLabels, noteIdsForLabel, listSubjectNoteLabels } from './noteLabels';
import { createLocalBackup, inspectLocalBackup, restoreLocalBackup, saveLocalBackup } from '@/features/backupService';
import { memoryBackupIO } from '@/features/testing/memoryBackupIO';
import { createNotePackage, importNotePackage, inspectNotePackage } from '@/features/noteShareService';
import { readBackupArchive } from '@/features/backupArchive';
import { renderNotePdfHtml } from '@/features/notePdf';
import { unzipSync } from 'fflate';
import {
  clearOwnerData, deleteArchivedSubject, getSubject, listDaySchedule, listSubjects, listTasks, saveScheduleSlot, saveSubject, saveSubjectWithSchedule, saveTask,
  setSubjectArchived, setTaskCompleted,
} from './repositories';

jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, text: string) => require('node:crypto').createHash(algorithm).update(text).digest('hex'),
}));
jest.mock('./supabase', () => ({ supabase: null }));
jest.mock('@/features/backupFiles', () => ({ backupIO: {} }));
jest.mock('@/features/sharePdf', () => ({ sharePdf: jest.fn() }));

// Execute the application's SQL against real SQLite. Only the Expo native bridge is replaced.
let sqlite: DatabaseSync;
let db: SQLiteDatabase;
const ownerId = 'guest:local';

function connection(sqlite: DatabaseSync): SQLiteDatabase {
  return {
    execAsync: async (sql: string) => { sqlite.exec(sql); },
    getFirstAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).run(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  db = connection(sqlite);
});

it('recovers a durable draft as one separate note without overwriting the original or leaking another owner', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Rascunhos', colorId: 'blue', kind: 'academic' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'Salvo' });
  const key = noteDraftKey(ownerId, subjectId, id);
  const value = JSON.stringify({ title: 'Edição', document: textNoteDocument('Texto ainda não salvo', () => 'p') });
  await writeNoteDraft(db, key, value);
  expect(await readNoteDraft(db, noteDraftKey('outra-conta', subjectId, id))).toBeNull();
  const draft = (await readNoteDraft(db, key))!;
  const recoveredId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Edição (rascunho recuperado)', document: draft.document, recovery: { key, value, copy: true } });
  expect((await getSubjectNote(db, ownerId, id))!.content).toBe('Salvo');
  expect((await getSubjectNote(db, ownerId, recoveredId))!.content).toBe('Texto ainda não salvo');
  expect(await readNoteDraft(db, key)).toBeNull();
  await expect(saveSubjectNote(db, ownerId, { subjectId, title: 'Repetida', document: draft.document, recovery: { key, value, copy: true } })).rejects.toThrow('já foi recuperado');
});

it('recovers attachment blocks as links to the original note without breaking ownership of files', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Rascunhos', colorId: 'blue', kind: 'academic' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'Texto' });
  await registerNoteAttachment(db, ownerId, { id: 'file1', noteId: id, name: 'Aula.png', mimeType: 'image/png', size: 3, storageKey: 'file1.png' });
  const document = readNoteDocument(JSON.stringify({ version: 1, blocks: [{ id: 'image', type: 'imageAttachment', props: { attachmentId: 'file1', name: 'Aula.png', mimeType: 'image/png', size: 3 }, children: [] }] }));
  const key = noteDraftKey(ownerId, subjectId, id), value = JSON.stringify({ title: 'Recuperada', document });
  await writeNoteDraft(db, key, value);
  const recoveredId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Recuperada', document, recovery: { key, value, copy: true } });
  const recovered = (await getSubjectNote(db, ownerId, recoveredId))!;
  expect(linkedNoteIds(recovered.document!)).toEqual(new Set([id]));
  expect(noteAttachmentIds(recovered.document!)).toEqual(new Set());
  expect((await getNoteAttachment(db, ownerId, 'file1')).noteId).toBe(id);
});

it('keeps a newer journal snapshot when saving an older snapshot and removes only the committed snapshot', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Rascunhos', colorId: 'blue', kind: 'academic' });
  const key = noteDraftKey(ownerId, subjectId);
  const document = textNoteDocument('Novo', () => 'p');
  const value = JSON.stringify({ title: 'Novo', document });
  await writeNoteDraft(db, key, value);
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Antigo', content: 'Antigo', recovery: { key, value: 'anterior' } });
  expect((await readNoteDraft(db, noteDraftKey(ownerId, subjectId, id)))!.value).toBe(value);
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Novo', document, recovery: { key, value } });
  expect(await readNoteDraft(db, key)).toBeNull();
});

it('does not consume a draft from another account even when the key is supplied explicitly', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Rascunhos', colorId: 'blue', kind: 'academic' });
  const key = noteDraftKey('outra-conta', subjectId);
  const document = textNoteDocument('Privado', () => 'p');
  const value = JSON.stringify({ title: 'Privado', document });
  await writeNoteDraft(db, key, value);
  await expect(saveSubjectNote(db, ownerId, { subjectId, title: 'Cópia', document, recovery: { key, value, copy: true } })).rejects.toThrow('não pertence');
  expect((await readNoteDraft(db, key))!.value).toBe(value);
});

it('rolls back the subject and its schedule when a schedule write fails', async () => {
  await migrateDatabase(db);
  await expect(saveSubjectWithSchedule(db, ownerId, { name: 'Teste', colorId: 'blue', kind: 'academic' }, [
    { weekday: 1, startTime: '09:00', endTime: '10:00' },
    { weekday: 9, startTime: '11:00', endTime: '12:00' },
  ], [])).rejects.toThrow();
  expect(await listSubjects(db, ownerId)).toEqual([]);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('rolls back edits and the sync queue if an updated schedule is invalid', async () => {
  await migrateDatabase(db);
  const id = await saveSubjectWithSchedule(db, ownerId, { name: 'Original', colorId: 'blue', kind: 'academic' }, [
    { weekday: 1, startTime: '09:00', endTime: '10:00' },
  ], []);
  const before = await getSubject(db, ownerId, id);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(saveSubjectWithSchedule(db, ownerId, { id, name: 'Alterada', colorId: 'red', kind: 'academic' }, [
    { id: before!.schedule[0].id, weekday: 9, startTime: '09:00', endTime: '10:00' },
  ], [])).rejects.toThrow();
  expect(await getSubject(db, ownerId, id)).toEqual(before);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
});

it('rejects schedule IDs belonging to another subject or owner without changing data', async () => {
  await migrateDatabase(db);
  const first = await saveSubjectWithSchedule(db, ownerId, { name: 'Primeira', colorId: 'blue', kind: 'academic' }, [], []);
  const second = await saveSubjectWithSchedule(db, ownerId, { name: 'Segunda', colorId: 'red', kind: 'academic' }, [
    { weekday: 1, startTime: '09:00', endTime: '10:00' },
  ], []);
  const before = await getSubject(db, ownerId, second);
  const slotId = before!.schedule[0].id;
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(saveSubjectWithSchedule(db, ownerId, { id: first, name: 'Mudança', colorId: 'blue', kind: 'academic' }, [
    { id: slotId, weekday: 1, startTime: '09:00', endTime: '10:00' },
  ], [])).rejects.toThrow();
  await expect(saveSubjectWithSchedule(db, 'outro', { id: second, name: 'Mudança', colorId: 'blue', kind: 'academic' }, [], [])).rejects.toThrow();
  expect(await getSubject(db, ownerId, second)).toEqual(before);
  expect((await getSubject(db, ownerId, first))!.name).toBe('Primeira');
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
});

afterEach(() => { sqlite.close(); jest.useRealTimers(); });

it('reports whether a manual checkpoint created a new snapshot or reused unchanged content', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Teste', colorId: 'blue' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: 'Inicial' });
  expect(await checkpointSubjectNote(db, ownerId, id)).toBe(false);
  sqlite.prepare('UPDATE subject_notes SET content=? WHERE id=?').run('Mudança', id);
  expect(await checkpointSubjectNote(db, ownerId, id)).toBe(true);
  expect(await checkpointSubjectNote(db, ownerId, id)).toBe(false);
});

it('exports selected pages and attachments, then imports an independent copy into the chosen discipline', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Privada', colorId: 'blue' });
  const destId = await saveSubject(db, 'friend', { name: 'Destino', colorId: 'red' });
  const root = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: '' });
  const child = await saveSubjectNote(db, ownerId, { subjectId, title: 'Filha', parentNoteId: root, content: 'Conteúdo filho' });
  const outside = await saveSubjectNote(db, ownerId, { subjectId, title: 'Não compartilhar', content: 'Segredo' });
  const file = { id: 'shared-image', noteId: root, storageKey: 'shared-image.png', name: 'foto.png', mimeType: 'image/png', size: 3 };
  await registerNoteAttachment(db, ownerId, file);
  const doc = textNoteDocument('', () => 'text');
  doc.blocks[0].content = [{ type: 'link', href: noteLink(outside), content: [{ type: 'text', text: 'Outra página', styles: {} }] }];
  doc.blocks.push({ id: 'image', type: 'imageAttachment', props: { attachmentId: file.id, name: file.name, mimeType: file.mimeType, size: file.size }, content: undefined, children: [] });
  await saveSubjectNote(db, ownerId, { id: root, subjectId, title: 'Aula', document: doc });
  const store = memoryBackupIO(); store.asset(file.storageKey, Uint8Array.from([1, 2, 3]));
  const one = await createNotePackage(db, ownerId, root, false, store.io);
  expect(one.data.tables.subject_notes).toHaveLength(1);
  expect(JSON.stringify(one.data)).not.toContain('Segredo');
  expect(JSON.stringify(one.data)).not.toContain('Privada');
  expect(linkedNoteIds(readNoteDocument(String(one.data.tables.subject_notes[0].document_json))).size).toBe(0);
  await expect(readBackupArchive(store.io, one.key)).rejects.toThrow();
  const full = await createNotePackage(db, ownerId, root, true, store.io);
  expect(full.data.tables.subject_notes.map((row) => row.id)).toEqual([root, child]);
  store.select(full.key);
  const inspected = (await inspectNotePackage(store.io))!;
  const pdf = await renderNotePdfHtml(full.data, new Map([[file.id, store.io.attachmentKey(file.storageKey)]]), store.io);
  expect(pdf).toContain('data:image/png;base64,AQID');
  const copiedRoot = await importNotePackage(db, 'friend', destId, inspected);
  const copiedNotes = await listSubjectNotes(db, 'friend', destId);
  expect(copiedNotes).toHaveLength(2);
  expect(copiedRoot).not.toBe(root);
  expect(copiedNotes.find((note) => note.title === 'Filha')?.parentNoteId).toBe(copiedRoot);
  const copied = (await getSubjectNote(db, 'friend', copiedRoot))!;
  const [newFileId] = [...noteAttachmentIds(copied.document!)];
  expect(newFileId).not.toBe(file.id);
  const copiedFile = await getNoteAttachment(db, 'friend', newFileId);
  expect(store.files.get(store.io.attachmentKey(copiedFile.storageKey))).toEqual(Uint8Array.from([1, 2, 3]));
  expect(await getSubjectNote(db, ownerId, root)).not.toBeNull();
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  await inspected.dispose(); await full.dispose(); await one.dispose();
});

it('preserves existing data and removes copied files if importing a note fails', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Origem', colorId: 'blue' });
  const root = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: '' });
  const file = { id: 'asset-pdf', noteId: root, storageKey: 'asset-pdf.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: 3 };
  await registerNoteAttachment(db, ownerId, file);
  const document: NoteDocument = { version: 1, blocks: [{ id: 'file', type: 'fileAttachment', props: { attachmentId: file.id, name: file.name, mimeType: file.mimeType, size: file.size }, children: [], content: undefined }] };
  await saveSubjectNote(db, ownerId, { id: root, subjectId, title: 'Aula', document });
  const store = memoryBackupIO(); store.asset(file.storageKey, Uint8Array.from([1,2,3]));
  const full = await createNotePackage(db, ownerId, root, true, store.io);
  store.select(full.key); const inspected = (await inspectNotePackage(store.io))!;
  const before = sqlite.prepare('SELECT * FROM subject_notes').all();
  await expect(importNotePackage(db, 'friend', 'missing-subject', inspected)).rejects.toThrow();
  expect(sqlite.prepare('SELECT * FROM subject_notes').all()).toEqual(before);
  expect([...store.files.keys()].filter((key) => key.startsWith('attachment:'))).toEqual([store.io.attachmentKey(file.storageKey)]);
  await inspected.dispose(); await full.dispose();
});

it('rejects a corrupted note package before importing anything', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Origem', colorId: 'blue' });
  const root = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: 'texto exclusivo' });
  const store = memoryBackupIO(); const archive = await createNotePackage(db, ownerId, root, false, store.io);
  const corrupted = new Uint8Array(store.files.get(archive.key)!);
  const needle = new TextEncoder().encode('texto exclusivo');
  const offset = corrupted.findIndex((_, i) => needle.every((byte, j) => corrupted[i + j] === byte));
  expect(offset).toBeGreaterThan(0); corrupted[offset] ^= 1;
  store.files.set(archive.key, corrupted); store.select(archive.key);
  const before = sqlite.prepare('SELECT * FROM subject_notes').all();
  await expect(inspectNotePackage(store.io)).rejects.toThrow();
  expect(sqlite.prepare('SELECT * FROM subject_notes').all()).toEqual(before);
  await archive.dispose();
});

it('does not create a partial package when a referenced local attachment is missing', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Origem', colorId: 'blue' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: '' });
  const file = { id: 'missing-file', noteId: id, storageKey: 'missing-file.pdf', name: 'a.pdf', mimeType: 'application/pdf', size: 3 };
  await registerNoteAttachment(db, ownerId, file);
  const doc: NoteDocument = { version: 1, blocks: [{ id: 'file', type: 'fileAttachment', props: { attachmentId: file.id, name: file.name, mimeType: file.mimeType, size: file.size }, content: undefined, children: [] }] };
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Aula', document: doc });
  const store = memoryBackupIO();
  await expect(createNotePackage(db, ownerId, id, false, store.io)).rejects.toThrow();
  expect(store.temporary.size).toBe(0);
  expect(await getSubjectNote(db, ownerId, id)).not.toBeNull();
});

it('renders PDF text safely with checked lists and does not execute note HTML', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Origem', colorId: 'blue' });
  const doc = textNoteDocument('<script>alert(1)</script>', () => 'text');
  doc.blocks.push({ id: 'check', type: 'checkListItem', props: { checked: true, backgroundColor: 'default', textColor: 'default', textAlignment: 'left' }, content: [{ type: 'text', text: 'Feito', styles: {} }], children: [] });
  const noteId = await saveSubjectNote(db, ownerId, { subjectId, title: '<Título>', document: doc });
  const store = memoryBackupIO(); const archive = await createNotePackage(db, ownerId, noteId, false, store.io);
  const html = await renderNotePdfHtml(archive.data, new Map(), store.io);
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(html).toContain('&lt;Título&gt;');
  expect(html).toContain('☑ Feito');
  expect(html).not.toContain('<script>');
  await archive.dispose();
});

it('syncs offline themes from a visitor and keeps each device selection independent', async () => {
  await migrateDatabase(db);
  const remote = createRemoteStore();
  const secondSqlite = new DatabaseSync(':memory:');
  const second = connection(secondSqlite);
  try {
    await migrateDatabase(second);
    const colors = { ...DARK_COLORS, advanced: { header: '#123456', noteCode: '#223344', completed: '#AABBCC' } };
    const id = await saveCustomTheme(db, ownerId, { name: 'Grafite', base: 'dark', colors });
    await writeAppearance(db, ownerId, { mode: 'custom', id });
    expect(await listCustomThemes(db, 'other')).toEqual([]);
    expect(Object.keys((await captureBackup(db, ownerId)).tables)).not.toContain('custom_themes');
    await synchronizeAccount(db, 'user', ownerId, remote.client);
    expect(await readAppearance(db, 'user')).toEqual({ mode: 'custom', id });
    expect(await listCustomThemes(db, ownerId)).toEqual([]);
    await synchronizeAccount(second, 'user', 'second-guest', remote.client);
    expect(await listCustomThemes(second, 'user')).toEqual([{ id, name: 'Grafite', base: 'dark', colors }]);
    expect(await readAppearance(second, 'user')).toEqual({ mode: 'system' });
    await writeAppearance(second, 'user', { mode: 'light' });
    await deleteCustomTheme(second, 'user', id);
    await synchronizeAccount(second, 'user', 'second-guest', remote.client);
    await synchronizeAccount(db, 'user', ownerId, remote.client);
    expect(await listCustomThemes(db, 'user')).toEqual([]);
    await expect(writeAppearance(db, 'user', { mode: 'custom', id })).rejects.toThrow('não está mais disponível');
    expect(await readAppearance(second, 'user')).toEqual({ mode: 'light' });
    await clearOwnerData(db, 'user');
    expect(await listCustomThemes(db, 'user')).toEqual([]);
  } finally {
    secondSqlite.close();
  }
});

it('upgrades existing themes with automatic advanced colors', async () => {
  await migrateDatabase(db);
  const id = await saveCustomTheme(db, ownerId, { name: 'Tema existente', base: 'dark', colors: DARK_COLORS });
  sqlite.exec('ALTER TABLE custom_themes DROP COLUMN advanced_colors; ALTER TABLE subjects DROP COLUMN custom_color; ALTER TABLE tasks DROP COLUMN custom_color; ALTER TABLE task_series DROP COLUMN custom_color; PRAGMA user_version = 16;');
  await migrateDatabase(db);
  const [theme] = await listCustomThemes(db, ownerId);
  expect(theme).toEqual({ id, name: 'Tema existente', base: 'dark', colors: { ...DARK_COLORS, advanced: {} } });
});

it('keeps added colors per profile and carries visitor colors into the account', async () => {
  await migrateDatabase(db);
  await addThemeColorChoice(db, ownerId, '#123abc');
  await addThemeColorChoice(db, 'user', '#abcdef');
  await addThemeColorChoice(db, ownerId, '#123ABC');
  expect(await readThemeColorChoices(db, ownerId)).toEqual(['#123ABC']);
  expect(await readThemeColorChoices(db, 'other')).toEqual([]);
  await synchronizeAccount(db, 'user', ownerId, createRemoteStore().client);
  expect(await readThemeColorChoices(db, 'user')).toEqual(['#123ABC', '#ABCDEF']);
  expect(await readThemeColorChoices(db, ownerId)).toEqual([]);
});

it('stores and synchronizes reminder settings for individual and recurring activities', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 8));
  await migrateDatabase(db);
  const id = await saveTask(db, ownerId, { title: 'Consulta', description: '', subjectId: null, dueDate: '2026-12-21', dueTime: '10:00', colorId: 'blue', reminderMinutes: 30 });
  await saveRecurringTask(db, ownerId, { title: 'Treino', description: '', subjectId: null, dueDate: '2026-12-20', dueTime: '09:00', colorId: 'green', reminderMinutes: 15 },
    { frequency: 'daily', weekdays: [], startDate: '2026-12-20', endDate: '2026-12-22', anchorDate: '2026-12-20', missedPolicy: 'carry' });
  expect((await listTasks(db, ownerId)).find((task) => task.id === id)?.reminderMinutes).toBe(30);
  expect((await listTasks(db, ownerId)).filter((task) => task.seriesId).map((task) => task.reminderMinutes)).toEqual([15, 15, 15]);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('tasks').find((task) => task.id === id)?.reminder_minutes).toBe(30);
  expect(remote.getRows('task_series')[0].reminder_minutes).toBe(15);
});

it('preserves custom colors in schedules, recurrence, backups and sync without changing legacy payloads', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 8));
  await migrateDatabase(db);
  const subjectId = await saveSubjectWithSchedule(db, ownerId, { name: 'Biologia', kind: 'academic', colorId: '#128A9B' },
    [{ weekday: 0, startTime: '19:00', endTime: '20:00', room: '' }], []);
  await saveRecurringTask(db, ownerId, { title: 'Revisão', description: '', subjectId, colorId: '#AB12CF', dueDate: '2026-12-20' },
    { frequency: 'daily', weekdays: [], startDate: '2026-12-20', endDate: '2026-12-21', anchorDate: '2026-12-20', missedPolicy: 'carry' });
  expect((await listDaySchedule(db, ownerId, 0))[0].subjectColorId).toBe('#128A9B');
  expect((await listTasks(db, ownerId)).map((task) => task.colorId)).toEqual(['#AB12CF', '#AB12CF']);
  const backup = await captureBackup(db, ownerId);
  expect(backup.tables.subjects[0].custom_color).toBe('#128A9B');
  expect(backup.tables.task_series[0].custom_color).toBe('#AB12CF');
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subjects')[0]).toMatchObject({ id: subjectId, color_id: 'blue' });
  expect(remote.getRows('subjects')[0]).not.toHaveProperty('custom_color');
  expect(remote.getRows('record_custom_colors')).toContainEqual(expect.objectContaining({ id: subjectId, color: '#128A9B', user_id: 'user' }));
  const secondSqlite = new DatabaseSync(':memory:');
  try {
    const second = connection(secondSqlite);
    await migrateDatabase(second);
    await synchronizeAccount(second, 'user', 'empty-guest', remote.client);
    expect((await getSubject(second, 'user', subjectId))?.colorId).toBe('#128A9B');
    expect((await listTasks(second, 'user')).every((task) => task.colorId === '#AB12CF')).toBe(true);
    jest.setSystemTime(new Date(2026, 11, 20, 9));
    await saveSubject(db, 'user', { id: subjectId, name: 'Biologia', colorId: 'blue' });
    await synchronizeAccount(db, 'user', ownerId, remote.client);
    await synchronizeAccount(second, 'user', 'empty-guest', remote.client);
    expect((await getSubject(second, 'user', subjectId))?.colorId).toBe('blue');
  } finally { secondSqlite.close(); }
});

it('upgrades backup tracking and its queue index atomically, preserving attachments, notes and pending work', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 10; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v11'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v11');
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Nota existente', content: 'Preservada' });
  await registerNoteAttachment(db, ownerId, { id: 'old-file', noteId: id, name: 'a.pdf', mimeType: 'application/pdf', size: 1, storageKey: 'old-file.pdf' });
  const before = await getSubjectNote(db, ownerId, id);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('CREATE TABLE backup_imports(owner_id TEXT)'); throw new Error('interrupted v11');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v11');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 10 });
  await migrateDatabase(db); await migrateDatabase(db);
  expect(await getSubjectNote(db, ownerId, id)).toEqual(before);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect(sqlite.prepare('SELECT backed_up_at FROM local_note_attachments').get()!.backed_up_at).toBeNull();
  expect(sqlite.prepare('PRAGMA index_list(sync_queue)').all()).toContainEqual(expect.objectContaining({ name: 'idx_queue_owner_entity' }));
});

it('rolls back the backup confirmation migration and can apply it again without changing existing backup records', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 11; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v12'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v12');
  sqlite.prepare('INSERT INTO backup_imports VALUES(?,?,?,?)').run(ownerId, 'existing-backup', 'hash', '2026-12-16');
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('ALTER TABLE local_note_attachments ADD COLUMN backed_up_at TEXT'); throw new Error('interrupted v12');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v12');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 11 });
  await migrateDatabase(db); await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM backup_imports').all()).toHaveLength(1);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 18 });
});

it('retries an interrupted attachment transfer migration without losing notes, files or queued edits', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 12; version++) migration.mockImplementationOnce(transaction);
  migration.mockImplementationOnce(async () => transaction(async () => {
    await db.execAsync('ALTER TABLE local_note_attachments ADD COLUMN sha256 TEXT');
    throw new Error('interrupted v13');
  }));
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v13');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 12 });
  expect(sqlite.prepare('PRAGMA table_info(local_note_attachments)').all().some((column) => column.name === 'sha256')).toBe(false);
  const subjectId = await saveSubject(db, ownerId, { name: 'Preservada', colorId: 'blue' });
  const noteId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Nota', content: 'Texto existente' });
  await registerNoteAttachment(db, ownerId, { id: 'old-file', noteId, name: 'a.pdf', mimeType: 'application/pdf', size: 4, storageKey: 'old-file.pdf' });
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  migration.mockRestore();
  await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect(sqlite.prepare('SELECT uploaded_at,local_available FROM local_note_attachments').get()).toEqual({ uploaded_at: null, local_available: 1 });
  expect((await getNoteAttachment(db, ownerId, 'old-file')).noteId).toBe(noteId);
});

it('rolls back an interrupted label migration, preserving notes and queued work', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 13; version++) migration.mockImplementationOnce(transaction);
  migration.mockImplementationOnce(async () => transaction(async () => {
    await db.execAsync('CREATE TABLE note_labels(id TEXT)'); throw new Error('interrupted v14');
  }));
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v14');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 13 });
  const subjectId = await saveSubject(db, ownerId, { name: 'Preservada', colorId: 'blue' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Nota', content: 'Texto anterior' });
  const queued = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  migration.mockRestore(); await migrateDatabase(db);
  expect((await getSubjectNote(db, ownerId, id))?.content).toBe('Texto anterior');
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queued);
});

it('saves and syncs labels and restores them from backup without exposing another owner', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Etiquetas', colorId: 'blue' });
  const noteId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Página', content: 'Texto' });
  const labelId = await saveLabel(db, ownerId, 'Revisar');
  await expect(saveLabel(db, ownerId, 'revisar')).rejects.toThrow('Já existe');
  await setNoteLabel(db, ownerId, noteId, labelId, true);
  expect(await noteIdsForLabel(db, ownerId, labelId)).toEqual([noteId]);
  expect(await listSubjectNoteLabels(db, ownerId, subjectId)).toEqual([{ noteId, id: labelId, name: 'Revisar' }]);
  expect(await listSubjectNoteLabels(db, 'other', subjectId)).toEqual([]);
  expect(await noteIdsForLabel(db, 'other', labelId)).toEqual([]);
  expect(await listLabels(db, ownerId, noteId)).toMatchObject([{ name: 'Revisar', selected: 1 }]);
  await saveLabel(db, ownerId, 'Importante', labelId);
  const remote = createRemoteStore(); await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('note_labels')).toMatchObject([{ name: 'Importante' }]);
  await clearOwnerData(db, 'user'); await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await noteIdsForLabel(db, 'user', labelId)).toEqual([noteId]);
  const store = memoryBackupIO(); const backup = await createLocalBackup(db, 'user', undefined, store.io); store.select(backup.key);
  const preview = (await inspectLocalBackup(undefined, store.io))!; await restoreLocalBackup(db, 'copy', preview);
  const restored = await listLabels(db, 'copy'); expect(restored).toHaveLength(1);
  const restoredIds = await noteIdsForLabel(db, 'copy', restored[0].id); expect(restoredIds).toHaveLength(1); expect(restoredIds[0]).not.toBe(noteId);
  await setNoteLabel(db, 'user', noteId, labelId, false); expect(await noteIdsForLabel(db, 'user', labelId)).toEqual([]);
  await setNoteLabel(db, 'user', noteId, labelId, true); await deleteLabel(db, 'user', labelId);
  expect(await listLabels(db, 'user')).toEqual([]); expect(await noteIdsForLabel(db, 'user', labelId)).toEqual([]);
  expect(await listSubjectNoteLabels(db, 'user', subjectId)).toEqual([]);
  await preview.dispose(); await backup.dispose();
});

it('exports a complete owner snapshot and restores isolated copies with attachments, links, trash, versions and recurrence intact', async () => {
  await migrateDatabase(db);
  jest.useFakeTimers().setSystemTime(new Date('2026-12-16T12:00:00Z'));
  const other = await saveSubject(db, 'another-owner', { name: 'Não exportar', colorId: 'blue' });
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  await saveScheduleSlot(db, ownerId, { subjectId, weekday: 3, startTime: '08:00', endTime: '09:00', room: '12' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aulas', content: '' });
  const child = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Citologia', content: '' });
  const trash = await saveSubjectNote(db, ownerId, { subjectId, title: 'Na lixeira', content: 'Preservar' });
  await deleteSubjectNote(db, ownerId, trash);
  const file = { id: 'image-backup', noteId: child, storageKey: 'image-backup.png', name: 'Célula.png', mimeType: 'image/png', size: 4 };
  await registerNoteAttachment(db, ownerId, file);
  const rich = textNoteDocument('', () => 'reference');
  rich.blocks[0].content = [{ type: 'link', href: noteLink(parent), content: [{ type: 'text', text: 'Aulas', styles: { bold: true } }] }];
  rich.blocks.push({ id: 'file', type: 'imageAttachment', props: { attachmentId: file.id, name: file.name, mimeType: file.mimeType, size: 4 }, content: undefined, children: [] });
  await saveSubjectNote(db, ownerId, { id: child, subjectId, title: 'Citologia', document: rich });
  await checkpointSubjectNote(db, ownerId, child);
  await setSubjectNoteFavorite(db, ownerId, child, true);
  await saveRecurringTask(db, ownerId, { title: 'Revisão', description: '', subjectId, dueDate: '2026-12-15', colorId: 'green' },
    { frequency: 'daily', weekdays: [], startDate: '2026-12-15', endDate: '2026-12-16', anchorDate: '2026-12-15', missedPolicy: 'carry' });
  const task = sqlite.prepare('SELECT id FROM tasks WHERE owner_id=? AND occurrence_date=?').get(ownerId, '2026-12-15')!;
  await setTaskCompleted(db, ownerId, String(task.id), true);
  await saveTaskNote(db, ownerId, { taskId: String(task.id), text: 'Andamento preservado' });
  await setSubjectArchived(db, ownerId, subjectId, true);
  const store = memoryBackupIO(); store.asset(file.storageKey, new Uint8Array([1,2,3,4]));
  const backup = await createLocalBackup(db, ownerId, undefined, store.io);
  expect(backup.data.tables.subjects.map((row) => row.id)).toEqual([subjectId]);
  expect(JSON.stringify(backup.data)).not.toContain(other);
  const archive = unzipSync(store.files.get(backup.key)!);
  expect(Object.keys(archive).sort()).toEqual(['attachments/image-backup', 'manifest.json']);
  expect(archive['attachments/image-backup']).toEqual(new Uint8Array([1,2,3,4]));
  expect(JSON.stringify(backup.data)).not.toContain('storage_key');
  const before = (await captureBackup(db, ownerId)).tables;
  store.select(backup.key);
  const preview = (await inspectLocalBackup(undefined, store.io))!;
  const targetOwner = 'restored-owner';
  const existing = await saveSubject(db, targetOwner, { name: 'Já existente', colorId: 'blue' });
  await restoreLocalBackup(db, targetOwner, preview);
  expect((await captureBackup(db, ownerId)).tables).toEqual(before);
  expect(await getSubject(db, targetOwner, existing)).not.toBeNull();
  const restoredSubject = sqlite.prepare('SELECT * FROM subjects WHERE owner_id=? AND name=?').get(targetOwner, 'Biologia')!;
  expect(restoredSubject.id).not.toBe(subjectId);
  expect(restoredSubject.archived_at).not.toBeNull();
  const notes = await listSubjectNotes(db, targetOwner, String(restoredSubject.id));
  const restoredParent = notes.find((note) => note.title === 'Aulas')!;
  const restoredChild = (await getSubjectNote(db, targetOwner, notes.find((note) => note.title === 'Citologia')!.id))!;
  expect(restoredChild).toMatchObject({ parentNoteId: restoredParent.id, favoritedAt: expect.any(String) });
  expect(linkedNoteIds(restoredChild.document!)).toEqual(new Set([restoredParent.id]));
  const restoredAssetId = [...noteAttachmentIds(restoredChild.document!)][0];
  expect(restoredAssetId).not.toBe(file.id);
  const restoredFile = await getNoteAttachment(db, targetOwner, restoredAssetId);
  expect(store.files.get(store.io.attachmentKey(restoredFile.storageKey))).toEqual(new Uint8Array([1,2,3,4]));
  expect(await listTrashedNotes(db, targetOwner)).toMatchObject([{ title: 'Na lixeira' }]);
  expect(await listNoteVersions(db, targetOwner, restoredChild.id)).toContainEqual(expect.objectContaining({ content: 'Aulas\nCélula.png' }));
  const restoredTask = sqlite.prepare('SELECT * FROM tasks WHERE owner_id=? AND occurrence_date=?').get(targetOwner, '2026-12-15')!;
  expect(restoredTask.completed).toBe(1);
  expect(restoredTask.id).toBe(await occurrenceId(String(restoredTask.recurrence_root_id), '2026-12-15'));
  expect(await listTaskNotes(db, targetOwner, String(restoredTask.id))).toMatchObject([{ text: 'Andamento preservado' }]);
  const count = sqlite.prepare('SELECT COUNT(*) AS count FROM tasks WHERE owner_id=?').get(targetOwner)!.count;
  await refreshRecurringTasks(db, targetOwner, '2026-12-17');
  expect(sqlite.prepare('SELECT COUNT(*) AS count FROM tasks WHERE owner_id=?').get(targetOwner)!.count).toBe(count);
  const records = (await captureBackup(db, targetOwner)).tables;
  expect(await restoreLocalBackup(db, targetOwner, preview)).toEqual({ alreadyImported: true });
  expect((await captureBackup(db, targetOwner)).tables).toEqual(records);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  await preview.dispose(); await backup.dispose();
});

it('does not change the database or keep new attachment copies if restoring fails at commit', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Origem', colorId: 'blue' });
  const noteId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Com arquivo', content: '' });
  await registerNoteAttachment(db, ownerId, { id: 'pdf', noteId, name: 'Aula.pdf', mimeType: 'application/pdf', size: 3, storageKey: 'pdf.pdf' });
  const store = memoryBackupIO(); store.asset('pdf.pdf', new Uint8Array([7,8,9]));
  const backup = await createLocalBackup(db, ownerId, undefined, store.io); store.select(backup.key);
  const preview = (await inspectLocalBackup(undefined, store.io))!;
  const before = (await captureBackup(db, ownerId)).tables;
  const keys = [...store.files.keys()].sort();
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const run = db.runAsync.bind(db);
  jest.spyOn(db, 'runAsync').mockImplementation(async (sql, ...params) => {
    if (sql.startsWith('INSERT INTO subject_notes')) throw new Error('disco cheio');
    return run(sql, ...params);
  });
  await expect(restoreLocalBackup(db, ownerId, preview)).rejects.toThrow('disco cheio');
  expect((await captureBackup(db, ownerId)).tables).toEqual(before);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect([...store.files.keys()].sort()).toEqual(keys);
  expect(await backupAlreadyImported(db, ownerId, backup.data.id, backup.fingerprint)).toBe(false);
});

it('confirms only files included in a saved backup and keeps new attachments protected', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const noteId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: '' });
  const store = memoryBackupIO();
  for (const id of ['old','new']) store.asset(`${id}.pdf`, new Uint8Array([1]));
  await registerNoteAttachment(db, ownerId, { id: 'old', noteId, name: 'old.pdf', mimeType: 'application/pdf', size: 1, storageKey: 'old.pdf' });
  const backup = await createLocalBackup(db, ownerId, undefined, store.io);
  await registerNoteAttachment(db, ownerId, { id: 'new', noteId, name: 'new.pdf', mimeType: 'application/pdf', size: 1, storageKey: 'new.pdf' });
  jest.spyOn(store.io, 'save').mockResolvedValueOnce('confirm');
  expect(await saveLocalBackup(db, ownerId, backup)).toBe('confirm');
  expect(sqlite.prepare('SELECT backed_up_at FROM local_note_attachments WHERE id=?').get('old')!.backed_up_at).toBeNull();
  await confirmBackupSaved(db, ownerId, backup.data.attachments.map((file) => file.id));
  expect(sqlite.prepare('SELECT backed_up_at FROM local_note_attachments WHERE id=?').get('old')!.backed_up_at).not.toBeNull();
  expect(sqlite.prepare('SELECT backed_up_at FROM local_note_attachments WHERE id=?').get('new')!.backed_up_at).toBeNull();
  await expect(clearOwnerData(db, ownerId)).rejects.toThrow('sem backup confirmado');
  const latest = await createLocalBackup(db, ownerId, undefined, store.io);
  const run = db.runAsync.bind(db);
  const update = jest.spyOn(db, 'runAsync').mockImplementation(async (sql, ...params) => {
    if (sql.startsWith('UPDATE local_note_attachments SET backed_up_at')) throw new Error('disco cheio');
    return run(sql, ...params);
  });
  try {
    await expect(saveLocalBackup(db, ownerId, latest)).resolves.toBe('saved-unconfirmed');
  } finally {
    update.mockRestore();
  }
  expect(sqlite.prepare('SELECT backed_up_at FROM local_note_attachments WHERE id=?').get('new')!.backed_up_at).toBeNull();
  await confirmBackupSaved(db, ownerId, latest.data.attachments.map((file) => file.id));
  await clearOwnerData(db, ownerId);
  expect(sqlite.prepare('SELECT * FROM local_note_attachments').all()).toEqual([]);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('downloads every page including tombstones even when the server caps pages below the requested size', async () => {
  await migrateDatabase(db);
  const remote = createRemoteStore({ pageCap: 37 });
  for (let index = 0; index < 1105; index++) remote.put('subjects', {
    id: `remote-${String(index).padStart(5,'0')}`, user_id: 'user', name: `Disciplina ${index}`, teacher: null, color_id: 'blue',
    updated_at: '2026-12-01T12:00:00Z', deleted_at: index === 1024 ? '2026-12-02T12:00:00Z' : null, kind: 'academic', archived_at: null,
  });
  remote.put('subjects', { ...remote.getRows('subjects')[0], id: 'another-owner', user_id: 'other' });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(sqlite.prepare('SELECT COUNT(*) AS count FROM subjects WHERE owner_id=?').get('user')!.count).toBe(1105);
  expect(await getSubject(db, 'user', 'remote-01024')).toBeNull();
  expect(await getSubject(db, 'user', 'remote-01104')).not.toBeNull();
  expect(remote.pages.filter((page) => page.table === 'subjects')).toHaveLength(31);
  expect(remote.pages.every((page) => page.limit === 100 && page.count <= 37)).toBe(true);
});

it('drains a growing local queue in bounded pages without skipping rows as acknowledgments remove them', async () => {
  await migrateDatabase(db);
  for (let index = 0; index < 215; index++) {
    const id = `queued-${String(index).padStart(4,'0')}`;
    sqlite.prepare(`INSERT INTO subjects(id,owner_id,name,color_id,updated_at) VALUES(?,?,?,?,?)`).run(id, ownerId, id, 'blue', '2026-12-01');
    sqlite.prepare(`INSERT INTO sync_queue VALUES(?,?,?,?,?)`).run('subjects', id, ownerId, 1, '2026-12-01');
  }
  const getAll = db.getAllAsync.bind(db);
  const lengths: number[] = [];
  jest.spyOn(db, 'getAllAsync').mockImplementation(async (sql, ...params) => {
    const rows = await getAll(sql, ...params);
    if (sql.includes('FROM sync_queue') && sql.includes('LIMIT')) lengths.push(rows.length);
    return rows;
  });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subjects')).toHaveLength(215);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
  expect(lengths.filter((length) => length > 0)).toEqual([100,100,15]);
});

it('retries an interrupted paginated pull without skipping earlier updates or creating duplicate rows', async () => {
  await migrateDatabase(db);
  let failed = false;
  const remote = createRemoteStore({ pageCap: 20, beforePage(table, after) {
    if (!failed && table === 'subjects' && after === 'remote-0019') { failed = true; throw new Error('conexão interrompida'); }
  } });
  for (let i = 0; i < 65; i++) remote.put('subjects', { id: `remote-${String(i).padStart(4,'0')}`, user_id: 'user',
    name: `Disciplina ${i}`, color_id: 'blue', teacher: null, kind: 'academic', archived_at: null,
    updated_at: '2026-12-01T12:00:00Z', deleted_at: null });
  await expect(synchronizeAccount(db, 'user', ownerId, remote.client)).rejects.toThrow('interrompida');
  expect(sqlite.prepare('SELECT COUNT(*) AS count FROM subjects').get()!.count).toBe(20);
  remote.put('subjects', { ...remote.getRows('subjects')[5], name: 'Edição durante a interrupção', updated_at: '2026-12-02T12:00:00Z' });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(sqlite.prepare('SELECT COUNT(*) AS count FROM subjects').get()!.count).toBe(65);
  expect(await getSubject(db, 'user', 'remote-0005')).toMatchObject({ name: 'Edição durante a interrupção' });
});

it('keeps an edit made during an upload pending and sends it on the following pass', async () => {
  await migrateDatabase(db);
  const id = await saveSubject(db, ownerId, { name: 'Primeira edição', colorId: 'blue' });
  let edited = false;
  const remote = createRemoteStore({ async beforeUploadResponse(table, row) {
    if (!edited && table === 'subjects' && row.id === id) {
      edited = true;
      await saveSubject(db, 'user', { id, name: 'Edição mais recente', colorId: 'blue' });
    }
  } });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubject(db, 'user', id)).toMatchObject({ name: 'Edição mais recente' });
  expect(remote.getRows('subjects')).toContainEqual(expect.objectContaining({ id, name: 'Edição mais recente' }));
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('upgrades v9 attachments atomically without changing pages, history or pending synchronization', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 9; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v10'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v10');
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Existente', content: 'Texto antes da migração' });
  const before = await getSubjectNote(db, ownerId, id);
  const history = await listNoteVersions(db, ownerId, id);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('CREATE TABLE local_note_attachments (id TEXT)');
    throw new Error('interrupted v10');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v10');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 9 });
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(await getSubjectNote(db, ownerId, id)).toEqual(before);
  expect(await listNoteVersions(db, ownerId, id)).toEqual(history);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect(await hasLocalNoteAttachments(db, ownerId)).toBe(false);
});

it('keeps attachment IDs portable, names searchable and removed blocks recoverable immediately from history and trash', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Citologia', content: '' });
  const attachment = { id: 'image-1', noteId: id, storageKey: 'image-1.png', name: 'Célula.png', mimeType: 'image/png', size: 42 };
  await registerNoteAttachment(db, ownerId, attachment);
  await expect(registerNoteAttachment(db, 'other', { ...attachment, id: 'wrong-owner', storageKey: 'wrong-owner.png' })).rejects.toThrow('conta');
  const document: NoteDocument = { version: 1, blocks: [{ id: 'image-block', type: 'imageAttachment',
    props: { attachmentId: attachment.id, name: attachment.name, mimeType: attachment.mimeType, size: attachment.size }, content: undefined, children: [] }] };
  expect(readNoteDocument(JSON.stringify(document))).toEqual(document);
  expect(noteAttachmentIds(document)).toEqual(new Set(['image-1']));
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Citologia', document });
  expect((await listSubjectNotes(db, ownerId, subjectId))[0].content).toBe('Célula.png');
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Citologia', document: textNoteDocument('Sem imagem', () => 'text') });
  const checkpoint = (await listNoteVersions(db, ownerId, id)).find((version) => version.content.includes('Célula.png'))!;
  expect(checkpoint).toBeTruthy();
  const current = (await getSubjectNote(db, ownerId, id))!;
  await restoreNoteVersion(db, ownerId, id, checkpoint.id, current.updatedAt);
  expect((await getSubjectNote(db, ownerId, id))?.document).toEqual(document);
  await deleteSubjectNote(db, ownerId, id);
  expect(await getNoteAttachment(db, ownerId, 'image-1')).toEqual(attachment);
  await restoreTrashedNote(db, ownerId, id);
  expect((await getSubjectNote(db, ownerId, id))?.document).toEqual(document);
  await expect(getNoteAttachment(db, 'other', 'image-1')).rejects.toThrow('neste aparelho');
});

it('moves attachment ownership with the guest and prevents clearing the only local copy on logout', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: '' });
  const file = { id: 'pdf-1', noteId: id, storageKey: 'pdf-1.pdf', name: 'Aula.pdf', mimeType: 'application/pdf', size: 100 };
  await registerNoteAttachment(db, ownerId, file);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getNoteAttachment(db, 'user', file.id)).toEqual(file);
  await expect(getNoteAttachment(db, ownerId, file.id)).rejects.toThrow('neste aparelho');
  const before = await getSubjectNote(db, 'user', id);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(clearOwnerData(db, 'user')).rejects.toThrow('apenas neste aparelho');
  expect(await getSubjectNote(db, 'user', id)).toEqual(before);
  expect(await getNoteAttachment(db, 'user', file.id)).toEqual(file);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect(remote.uploads.some((upload) => JSON.stringify(upload.row).includes('storage_key'))).toBe(false);
});

it('rejects unsafe attachment addresses, unsupported inline images and oversized files without changing note data', () => {
  expect(attachmentMimeType('AULA.PDF')).toBe('application/pdf');
  expect(attachmentMimeType('foto.PNG', 'application/octet-stream')).toBe('image/png');
  expect(() => assertAttachmentStorageKey('../another-user/file.png')).toThrow('endereço');
  expect(() => assertAttachmentStorageKey('file:///private/data')).toThrow('endereço');
  expect(() => validateAttachment('foto.png', 'image/png', MAX_IMAGE_BYTES + 1, 'image')).toThrow('10 MB');
  expect(() => validateAttachment('arquivo.pdf', 'application/pdf', MAX_FILE_BYTES + 1, 'file')).toThrow('25 MB');
  expect(() => validateAttachment('imagem.svg', 'image/svg+xml', 20, 'image')).toThrow('Escolha uma imagem');
  const document: NoteDocument = { version: 1, blocks: [{ id: 'file', type: 'fileAttachment',
    props: { attachmentId: 'asset-1', name: 'Arquivo.pdf', mimeType: 'application/pdf', size: 0 }, content: undefined, children: [] }] };
  expect(readNoteDocument(JSON.stringify(document))).toEqual(document);
  expect(() => readNoteDocument(JSON.stringify({ ...document, blocks: [{ ...document.blocks[0], props: {
    ...document.blocks[0].props, attachmentId: 'https://example.com/tracker.png',
  } }] }))).toThrow('blocos');
});

it('upgrades v8 recovery atomically without changing notes or pending sync and retries after failure', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 8; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v9'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v9');
  const subject = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const document = textNoteDocument('Conteúdo anterior', () => 'legacy-block');
  sqlite.prepare(`INSERT INTO subject_notes
    (id,owner_id,subject_id,title,content,document_json,created_at,updated_at,deleted_at,favorited_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run('legacy', ownerId, subject, 'Anterior', 'Conteúdo anterior',
    JSON.stringify(document), '2026-12-12', '2026-12-12', '2026-12-13', '2026-12-12');
  const before = sqlite.prepare('SELECT * FROM subject_notes').all();
  const queue = sqlite.prepare('SELECT * FROM sync_queue').all();
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('CREATE TABLE subject_note_versions (id TEXT)');
    throw new Error('interrupted v9');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v9');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 8 });
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM subject_notes').all()).toEqual(before);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual(queue);
  expect(sqlite.prepare('SELECT * FROM subject_note_versions').all()).toEqual([]);
  expect(await listTrashedNotes(db, ownerId)).toMatchObject([{ id: 'legacy', favoritedAt: '2026-12-12' }]);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('groups automatic checkpoints, supports manual versions and deduplicates unchanged snapshots', async () => {
  await migrateDatabase(db);
  jest.useFakeTimers().setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Primeiro', content: 'A' });
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Segundo', content: 'B' });
  expect(await listNoteVersions(db, ownerId, id)).toMatchObject([{ title: 'Primeiro', content: 'A' }]);
  await checkpointSubjectNote(db, ownerId, id);
  await checkpointSubjectNote(db, ownerId, id);
  expect(await listNoteVersions(db, ownerId, id)).toHaveLength(2);
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Terceiro', content: 'C' });
  jest.setSystemTime(new Date('2026-12-16T12:05:01.000Z'));
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Quarto', content: 'D' });
  expect((await listNoteVersions(db, ownerId, id)).map((version) => version.content)).toEqual(['C', 'B', 'A']);
  await expect(checkpointSubjectNote(db, 'other', id)).rejects.toThrow('conta');
  expect(await listNoteVersions(db, 'other', id)).toEqual([]);
});

it('restores rich content without changing note identity, favorites or hierarchy and retains the displaced content', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Pai', content: '' });
  const rich = textNoteDocument('Texto com estilo', () => 'styled');
  rich.blocks[0].content = [{ type: 'text', text: 'Texto com estilo', styles: { bold: true } }];
  const id = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Original', document: rich });
  const initial = (await listNoteVersions(db, ownerId, id))[0];
  await setSubjectNoteFavorite(db, ownerId, id, true);
  const newer = textNoteDocument('Edição recente', () => 'recent');
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Atual', document: newer });
  const before = (await getSubjectNote(db, ownerId, id))!;
  await restoreNoteVersion(db, ownerId, id, initial.id, before.updatedAt);
  const restored = (await getSubjectNote(db, ownerId, id))!;
  expect(restored).toMatchObject({ id, subjectId, title: 'Original', document: rich, content: 'Texto com estilo',
    parentNoteId: parent, favoritedAt: before.favoritedAt, createdAt: before.createdAt });
  expect(restored.updatedAt > before.updatedAt).toBe(true);
  const backup = (await listNoteVersions(db, ownerId, id)).find((version) => version.kind === 'before_restore')!;
  expect((await getNoteVersion(db, ownerId, id, backup.id)).document).toEqual(newer);
  await restoreNoteVersion(db, ownerId, id, backup.id, restored.updatedAt);
  expect(await getSubjectNote(db, ownerId, id)).toMatchObject({ title: 'Atual', document: newer });
});

it('rejects a stale restore and versions from another note or owner without changing the document', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'A' });
  const version = (await listNoteVersions(db, ownerId, id))[0];
  const old = (await getSubjectNote(db, ownerId, id))!;
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Recente', content: 'B' });
  const current = (await getSubjectNote(db, ownerId, id))!;
  const otherId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Outra', content: 'C' });
  const otherVersion = (await listNoteVersions(db, ownerId, otherId))[0];
  await expect(restoreNoteVersion(db, ownerId, id, version.id, old.updatedAt)).rejects.toThrow('alterada');
  await expect(restoreNoteVersion(db, ownerId, id, otherVersion.id, current.updatedAt)).rejects.toThrow('versão');
  await expect(getNoteVersion(db, 'another', id, version.id)).rejects.toThrow('conta');
  expect(await getSubjectNote(db, ownerId, id)).toEqual(current);
});

it('keeps trash, children, favorite and links recoverable, scoped by owner and visible in archived notebooks', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Pai', content: 'A' });
  const child = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Filha', content: '' });
  await setSubjectNoteFavorite(db, ownerId, parent, true);
  await saveSubjectNote(db, ownerId, { id: parent, subjectId, title: 'Pai', content: 'Último rascunho' });
  await setSubjectArchived(db, ownerId, subjectId, true);
  await deleteSubjectNote(db, ownerId, parent);
  expect(await getSubjectNote(db, ownerId, parent)).toBeNull();
  expect(await listNoteVersions(db, ownerId, parent)).toEqual([]);
  expect(noteChildren(await listSubjectNotes(db, ownerId, subjectId), null).map((note) => note.id)).toEqual([child]);
  expect(await listTrashedNotes(db, ownerId)).toMatchObject([{ id: parent, content: 'Último rascunho', subjectArchivedAt: expect.any(String) }]);
  expect(await listTrashedNotes(db, 'other')).toEqual([]);
  await expect(restoreTrashedNote(db, 'other', parent)).rejects.toThrow('conta');
  await restoreTrashedNote(db, ownerId, parent);
  await restoreTrashedNote(db, ownerId, parent); // Retry is safe.
  expect(await listTrashedNotes(db, ownerId)).toEqual([]);
  expect(await getSubjectNote(db, ownerId, parent)).toMatchObject({ content: 'Último rascunho', favoritedAt: expect.any(String) });
  expect(noteChildren(await listSubjectNotes(db, ownerId, subjectId), parent).map((note) => note.id)).toEqual([child]);
  expect(await listNoteVersions(db, ownerId, parent)).toContainEqual(expect.objectContaining({ kind: 'before_delete', content: 'Último rascunho' }));
});

it('rolls back restoring content together with its backup and queue if a write fails', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'A' });
  const version = (await listNoteVersions(db, ownerId, id))[0];
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Atual', content: 'B' });
  const current = (await getSubjectNote(db, ownerId, id))!;
  const versions = await listNoteVersions(db, ownerId, id);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const run = db.runAsync.bind(db);
  jest.spyOn(db, 'runAsync').mockImplementation(async (sql, ...params) => {
    if (sql.startsWith('UPDATE subject_notes SET title=')) throw new Error('disco cheio');
    return run(sql, ...params);
  });
  await expect(restoreNoteVersion(db, ownerId, id, version.id, current.updatedAt)).rejects.toThrow('disco cheio');
  expect(await getSubjectNote(db, ownerId, id)).toEqual(current);
  expect(await listNoteVersions(db, ownerId, id)).toEqual(versions);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
});

it('syncs recovery from guest to account and reloads trash and versions after clearing the account cache', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'A' });
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Atual', content: 'B' });
  await deleteSubjectNote(db, ownerId, id);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subject_note_versions')).toHaveLength(2);
  expect(remote.uploads.findIndex((upload) => upload.table === 'subject_notes'))
    .toBeLessThan(remote.uploads.findIndex((upload) => upload.table === 'subject_note_versions'));
  await clearOwnerData(db, 'user');
  expect(sqlite.prepare('SELECT * FROM subject_note_versions').all()).toEqual([]);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await listTrashedNotes(db, 'user')).toMatchObject([{ id }]);
  await restoreTrashedNote(db, 'user', id);
  const versions = await listNoteVersions(db, 'user', id);
  expect(versions).toHaveLength(2);
  const current = (await getSubjectNote(db, 'user', id))!;
  await restoreNoteVersion(db, 'user', id, versions.find((version) => version.content === 'A')!.id, current.updatedAt);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', id)).toMatchObject({ title: 'Original', content: 'A' });
  expect(await listNoteVersions(db, 'user', id)).toContainEqual(expect.objectContaining({ content: 'B' }));
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('preserves local content before a newer cloud edit wins a synchronization conflict', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Original', content: 'A' });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await saveSubjectNote(db, 'user', { id, subjectId, title: 'Rascunho local', content: 'B' });
  remote.put('subject_notes', { ...remote.getRows('subject_notes')[0], title: 'Nuvem', content: 'C',
    updated_at: new Date(Date.now() + 60000).toISOString() });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', id)).toMatchObject({ title: 'Nuvem', content: 'C' });
  expect(await listNoteVersions(db, 'user', id)).toContainEqual(expect.objectContaining({ kind: 'before_sync', content: 'B' }));
  expect(remote.getRows('subject_note_versions')).toContainEqual(expect.objectContaining({ content: 'B' }));
});

it('upgrades v1 without losing tasks, completed/deleted state, schedules or pending sync', async () => {
  // Stop just before v2, leaving the original v1 schema installed.
  jest.spyOn(db, 'withTransactionAsync').mockRejectedValueOnce(new Error('before v2'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v2');
  sqlite.exec(`
    INSERT INTO subjects VALUES ('subject', '${ownerId}', 'Matemática', 'Ana', 'blue', '2026-12-01', NULL, 4);
    INSERT INTO schedule_slots VALUES ('slot', '${ownerId}', 'subject', 1, '08:00', '09:00', '12', '2026-12-01', NULL, 1);
    INSERT INTO tasks VALUES ('task', '${ownerId}', 'subject', 'Revisar', '', '2026-12-10', 'blue', 1, '2026-12-01', NULL, 3);
    INSERT INTO tasks VALUES ('deleted', '${ownerId}', 'subject', 'Antiga', '', '2026-12-09', 'red', 0, '2026-12-01', '2026-12-01', 2);
    INSERT INTO sync_queue VALUES ('tasks', 'task', '${ownerId}', 3, '2026-12-01');
  `);
  const tasksBefore = sqlite.prepare('SELECT * FROM tasks ORDER BY id').all();
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM tasks ORDER BY id').all()).toEqual(
    tasksBefore.map((task) => ({ ...task, due_time: null, series_id: null, recurrence_root_id: null,
      occurrence_date: null, is_override: 0, missed_policy: 'carry', completed_at: null, reminder_minutes: null, custom_color: null })),
  );
  expect(await listSubjects(db, ownerId)).toEqual([
    expect.objectContaining({ kind: 'academic', archivedAt: null, schedule: [expect.objectContaining({ id: 'slot' })] }),
  ]);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toHaveLength(1);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 18 });
});

it('creates, edits and completes tasks without a discipline or date; sorts undated tasks last', async () => {
  await migrateDatabase(db);
  const id = await saveTask(db, ownerId, {
    title: 'Comprar pão', description: '', subjectId: null, dueDate: null, colorId: 'orange',
  });
  await saveTask(db, ownerId, {
    title: 'Consulta', description: '', subjectId: null, dueDate: '2026-12-10', dueTime: '09:30', colorId: 'green',
  });
  const tasks = await listTasks(db, ownerId);
  expect(tasks.map((task) => task.title)).toEqual(['Consulta', 'Comprar pão']);
  expect(tasks[1]).toMatchObject({ id, subjectId: null, subjectName: 'Sem disciplina', dueDate: null });
  await saveTask(db, ownerId, { ...tasks[1], title: 'Comprar frutas' });
  await setTaskCompleted(db, ownerId, id, true);
  expect(await listTasks(db, ownerId, 'completed')).toEqual([
    expect.objectContaining({ id, title: 'Comprar frutas', completed: true, subjectId: null, dueDate: null }),
  ]);
});

it('rolls back an interrupted upgrade so the existing database can be upgraded again', async () => {
  jest.spyOn(db, 'withTransactionAsync').mockRejectedValueOnce(new Error('before v2'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v2');
  const originalExec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(originalExec).mockImplementationOnce(async () => {
    sqlite.exec("ALTER TABLE subjects ADD COLUMN kind TEXT NOT NULL DEFAULT 'academic'");
    throw new Error('interrupted migration');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted migration');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
  expect(sqlite.prepare('PRAGMA table_info(subjects)').all().some((column) => column.name === 'kind')).toBe(false);
  await migrateDatabase(db);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 18 });
});

it('archives/restores without touching activities, schedules or their historical links', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'História', colorId: 'blue' });
  await saveScheduleSlot(db, ownerId, { subjectId, weekday: 1, startTime: '08:00', endTime: '09:00' });
  await saveTask(db, ownerId, { subjectId, title: 'Revisar', description: '', dueDate: null, colorId: 'blue' });
  const taskBefore = sqlite.prepare('SELECT * FROM tasks').get();
  const slotBefore = sqlite.prepare('SELECT * FROM schedule_slots').get();

  await setSubjectArchived(db, ownerId, subjectId, true);
  await saveSubject(db, ownerId, { id: subjectId, name: 'História', colorId: 'blue' });
  expect(await listSubjects(db, ownerId)).toEqual([]);
  expect(await listSubjects(db, ownerId, 'archived')).toHaveLength(1);
  expect(await listDaySchedule(db, ownerId, 1)).toEqual([]);
  expect(await listTasks(db, ownerId, 'pending')).toEqual([
    expect.objectContaining({ subjectId, subjectName: 'História', subjectArchivedAt: expect.any(String) }),
  ]);
  expect(sqlite.prepare('SELECT * FROM tasks').get()).toEqual(taskBefore);
  expect(sqlite.prepare('SELECT * FROM schedule_slots').get()).toEqual(slotBefore);
  expect(sqlite.prepare("SELECT version FROM sync_queue WHERE entity_type='subjects'").get()).toEqual({ version: 3 });

  await setSubjectArchived(db, ownerId, subjectId, false);
  expect(await listSubjects(db, ownerId)).toHaveLength(1);
  expect(await listDaySchedule(db, ownerId, 1)).toHaveLength(1);
  expect(sqlite.prepare('SELECT * FROM tasks').get()).toEqual(taskBefore);
});

it('deletes only archived subjects owned by the current account and retains linked rows for backup', async () => {
  await migrateDatabase(db);
  const input = { name: 'História', colorId: 'blue' as const };
  const id = await saveSubject(db, ownerId, input);
  const noteId = await saveSubjectNote(db, ownerId, { subjectId: id, title: 'Resumo', content: '' });
  await saveTask(db, ownerId, { subjectId: id, title: 'Estudar', description: '', dueDate: null, colorId: 'blue' });
  await saveScheduleSlot(db, ownerId, { subjectId: id, weekday: 1, startTime: '08:00', endTime: '09:00' });
  await expect(deleteArchivedSubject(db, ownerId, id)).rejects.toThrow('A disciplina precisa estar arquivada');
  await setSubjectArchived(db, ownerId, id, true);
  await deleteArchivedSubject(db, 'other-owner', id);
  expect(await listSubjects(db, ownerId, 'archived')).toHaveLength(1);
  expect(await listTasks(db, ownerId, 'pending')).toHaveLength(1);

  await deleteArchivedSubject(db, ownerId, id);
  await deleteArchivedSubject(db, ownerId, id);
  expect(await listSubjects(db, ownerId, 'archived')).toEqual([]);
  expect(await getSubject(db, ownerId, id)).toBeNull();
  expect(await listTasks(db, ownerId)).toEqual([]);
  expect(await getSubjectNote(db, ownerId, noteId)).toBeNull();
  const { tables } = await captureBackup(db, ownerId);
  expect(tables.subjects).toEqual([expect.objectContaining({ id, deleted_at: expect.any(String) })]);
  expect(tables.subject_notes).toHaveLength(1);
  expect(tables.tasks).toHaveLength(1);
  expect(tables.schedule_slots).toHaveLength(1);
  expect(sqlite.prepare("SELECT version FROM sync_queue WHERE entity_type='subjects' AND entity_id=?").get(id)).toEqual({ version: 3 });
});

it('keeps schedules visible when switching discipline kind and only shows teachers for academic subjects', async () => {
  await migrateDatabase(db);
  const input = { name: 'Estudos', teacher: 'Ana', colorId: 'purple' as const };
  const id = await saveSubject(db, ownerId, input);
  const slotId = await saveScheduleSlot(db, ownerId, { subjectId: id, weekday: 2, startTime: '10:00', endTime: '11:00' });
  await saveSubject(db, ownerId, { ...input, id, kind: 'everyday' });
  const everydayId = await saveSubjectWithSchedule(db, ownerId, { name: 'Treino', colorId: 'green', kind: 'everyday' },
    [{ weekday: 2, startTime: '12:00', endTime: '13:00' }], []);
  expect(await listDaySchedule(db, ownerId, 2)).toEqual([
    expect.objectContaining({ id: slotId, subjectId: id, teacher: null }),
    expect.objectContaining({ subjectId: everydayId, startTime: '12:00' }),
  ]);
  await setSubjectArchived(db, ownerId, everydayId, true);
  await saveSubject(db, ownerId, { ...input, id, kind: 'academic' });
  expect(await listDaySchedule(db, ownerId, 2)).toEqual([expect.objectContaining({ id: slotId, teacher: 'Ana' })]);
});

it('prevents assigning new tasks to archived or other users disciplines, while allowing existing tasks to be edited', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Trabalho', kind: 'everyday', colorId: 'green' });
  const input = { subjectId, title: 'Enviar proposta', description: '', dueDate: null, colorId: 'green' as const };
  const id = await saveTask(db, ownerId, input);
  await setSubjectArchived(db, ownerId, subjectId, true);
  await expect(saveTask(db, ownerId, input)).rejects.toThrow('disciplina ativa');
  await expect(saveTask(db, 'other-owner', input)).rejects.toThrow('disciplina ativa');
  await saveTask(db, ownerId, { ...input, id, title: 'Revisar proposta' });
  expect(await listTasks(db, ownerId)).toEqual([expect.objectContaining({ title: 'Revisar proposta', subjectId })]);
  expect(await listTasks(db, 'other-owner')).toEqual([]);
});

it('rejects a time without a date and keeps the database and sync queue untouched on failure', async () => {
  await migrateDatabase(db);
  await expect(saveTask(db, ownerId, {
    subjectId: null, title: 'Consulta', description: '', dueDate: null, dueTime: '09:00', colorId: 'blue',
  })).rejects.toThrow('data e um horário');
  expect(await listTasks(db, ownerId)).toEqual([]);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('loads example data without nested transactions and can resume without duplicating records', async () => {
  await migrateDatabase(db);
  await loadDemoData(db, ownerId);
  await loadDemoData(db, ownerId);
  expect(await listSubjects(db, ownerId)).toHaveLength(4);
  expect(await listTasks(db, ownerId)).toHaveLength(5);
  expect(sqlite.prepare('SELECT * FROM schedule_slots').all()).toHaveLength(5);
});

const dailyRule: RecurrenceRule = {
  frequency: 'daily', weekdays: [], startDate: '2026-12-09', endDate: '2026-12-15',
  anchorDate: '2026-12-09', missedPolicy: 'carry',
};
const routineInput = { title: 'Treino', description: 'Caminhada', subjectId: null, dueDate: '2026-12-09', colorId: 'green' as const };

async function prepareRecurringTest() {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00'));
  await migrateDatabase(db);
}

it('materializes independently addressable occurrences and does not duplicate/requeue on refresh', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const initial = await listTasks(db, ownerId);
  expect(initial).toHaveLength(7);
  expect(new Set(initial.map((task) => task.id)).size).toBe(7);
  expect(initial[0].id).toBe(await occurrenceId(initial[0].recurrenceRootId!, '2026-12-09'));
  expect(initial[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await Promise.all([refreshRecurringTasks(db, ownerId), refreshRecurringTasks(db, ownerId)]);
  expect(await listTasks(db, ownerId)).toEqual(initial);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  await setTaskCompleted(db, ownerId, initial[0].id, true);
  await refreshRecurringTasks(db, ownerId);
  expect(await listTasks(db, ownerId, 'completed')).toEqual([
    expect.objectContaining({ id: initial[0].id, completedAt: expect.any(String) }),
  ]);
  expect(await listTasks(db, ownerId, 'pending')).toHaveLength(6);
});

it('edits and cancels only one occurrence, preserving the exception through later generation', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const initial = await listTasks(db, ownerId);
  await saveRecurringTask(db, ownerId, { ...initial[1], title: 'Treino leve', dueDate: '2026-12-11' }, dailyRule, 'only');
  await stopRecurringTask(db, ownerId, initial[2].id, 'only');
  await refreshRecurringTasks(db, ownerId);
  const after = await listTasks(db, ownerId);
  expect(after).toHaveLength(6);
  expect(after.find((task) => task.id === initial[1].id)).toMatchObject({ title: 'Treino leve', occurrenceDate: '2026-12-10', dueDate: '2026-12-11', isOverride: true });
  expect(after.find((task) => task.id === initial[0].id)).toEqual(initial[0]);
  expect(after.some((task) => task.id === initial[2].id)).toBe(false);
});

it('changes this and following occurrences without rewriting earlier history or duplicating dates', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const initial = await listTasks(db, ownerId);
  await setTaskCompleted(db, ownerId, initial[0].id, true);
  const history = sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(initial[0].id);
  const previousPending = sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(initial[1].id);
  await saveRecurringTask(db, ownerId, { ...initial[2], title: 'Treino novo' }, { ...dailyRule, startDate: initial[2].dueDate! }, 'following');
  await refreshRecurringTasks(db, ownerId);
  const after = await listTasks(db, ownerId);
  expect(after).toHaveLength(7);
  expect(sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(initial[1].id)).toEqual(previousPending);
  expect(after.filter((task) => task.dueDate! >= '2026-12-11').every((task) => task.title === 'Treino novo')).toBe(true);
  expect(after.find((task) => task.id === initial[2].id)?.recurrenceRootId).toBe(initial[0].recurrenceRootId);
  expect(sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(initial[0].id)).toEqual(history);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('derives missed status offline after midnight while preserving late completion time', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, { ...dailyRule, missedPolicy: 'close' });
  const first = (await listTasks(db, ownerId))[0];
  jest.setSystemTime(new Date('2026-12-10T09:00:00'));
  await refreshRecurringTasks(db, ownerId);
  expect(await listTasks(db, ownerId, 'history')).toEqual([expect.objectContaining({ id: first.id, status: 'missed', completed: false })]);
  expect(await listTasks(db, ownerId, 'pending')).toHaveLength(6);
  await setTaskCompleted(db, ownerId, first.id, true);
  const completed = (await listTasks(db, ownerId, 'completed'))[0];
  expect(completed.completedAt).toBe(new Date().toISOString());
  expect(completed.dueDate).toBe('2026-12-09');
  await expect(saveRecurringTask(db, ownerId, completed, { ...dailyRule, startDate: '2026-12-09' }, 'following'))
    .rejects.toThrow('preservar o histórico');
});

it('does not create backlog for archived days and resumes without losing old pendencies', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Exercícios', kind: 'everyday', colorId: 'green' });
  await saveRecurringTask(db, ownerId, { ...routineInput, subjectId }, dailyRule);
  const initial = await listTasks(db, ownerId);
  await setSubjectArchived(db, ownerId, subjectId, true);
  expect((await listTasks(db, ownerId)).map((task) => task.dueDate)).toEqual(['2026-12-09']);
  jest.setSystemTime(new Date('2026-12-12T12:00:00'));
  await setSubjectArchived(db, ownerId, subjectId, false);
  const resumed = await listTasks(db, ownerId);
  expect(resumed.map((task) => task.dueDate)).toEqual(['2026-12-09', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
  expect(resumed[0].id).toBe(initial[0].id);
  expect(resumed.find((task) => task.dueDate === '2026-12-12')?.id).toBe(initial[3].id);
  expect(sqlite.prepare('SELECT ended_at FROM subject_pauses').get()?.ended_at).not.toBeNull();
});

it('removes pre-generated archived days even when a device learns about the pause after those days passed', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Trabalho', kind: 'everyday', colorId: 'blue' });
  await saveRecurringTask(db, ownerId, { ...routineInput, subjectId }, dailyRule);
  // Simulate a pause received from another device after a period offline.
  sqlite.prepare('INSERT INTO subject_pauses (id, owner_id, subject_id, started_at, ended_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('pause', ownerId, subjectId, new Date('2026-12-09T13:00:00').toISOString(), new Date('2026-12-12T10:00:00').toISOString(), new Date('2026-12-12T10:00:00').toISOString());
  jest.setSystemTime(new Date('2026-12-13T12:00:00'));
  await refreshRecurringTasks(db, ownerId);
  expect((await listTasks(db, ownerId)).some((task) => ['2026-12-10', '2026-12-11'].includes(task.dueDate!))).toBe(false);
});

it('stops future repetition while preserving completed occurrences and earlier history', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const initial = await listTasks(db, ownerId);
  await setTaskCompleted(db, ownerId, initial[4].id, true);
  await stopRecurringTask(db, ownerId, initial[2].id, 'following');
  await refreshRecurringTasks(db, ownerId);
  const remaining = await listTasks(db, ownerId);
  expect(new Set(remaining.map((task) => task.id))).toEqual(new Set([initial[0].id, initial[1].id, initial[4].id]));
});

it('materializes a future start beyond the usual preview window', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, { ...routineInput, dueDate: '2027-03-31' }, {
    ...dailyRule, frequency: 'monthly', startDate: '2027-03-31', anchorDate: '2027-03-31', endDate: '2027-05-31',
  });
  expect((await listTasks(db, ownerId)).map((task) => task.dueDate)).toEqual(['2027-03-31', '2027-04-30']);
});

it('syncs series before occurrences, preserves stable IDs on login and serializes boolean flags', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Exercícios', kind: 'everyday', colorId: 'green' });
  await saveRecurringTask(db, ownerId, { ...routineInput, subjectId }, dailyRule);
  const initialIds = (await listTasks(db, ownerId)).map((task) => task.id);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.uploads[0].table).toBe('subjects');
  expect(remote.uploads.findIndex((item) => item.table === 'task_series')).toBeLessThan(remote.uploads.findIndex((item) => item.table === 'tasks'));
  expect(remote.getRows('tasks')).toHaveLength(7);
  expect(remote.getRows('tasks')[0]).toMatchObject({ completed: false, is_override: false, user_id: 'user' });
  expect(remote.getRows('tasks')[0]).not.toHaveProperty('owner_id');
  expect((await listTasks(db, 'user')).map((task) => task.id)).toEqual(initialIds);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('tasks')).toHaveLength(7);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('downloads a routine on another device and generates exactly the same occurrence IDs', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  const initialIds = (await listTasks(db, 'user')).map((task) => task.id);
  const templatesOnly = createRemoteStore();
  for (const series of remote.getRows('task_series')) templatesOnly.put('task_series', series);
  sqlite.exec('DELETE FROM tasks; DELETE FROM task_series; DELETE FROM sync_queue;');
  await synchronizeAccount(db, 'user', 'guest:other-device', templatesOnly.client);
  expect((await listTasks(db, 'user')).map((task) => task.id)).toEqual(initialIds);
  expect(templatesOnly.getRows('tasks')).toHaveLength(7);
});

it('does not let a generated snapshot overwrite a remote completion, even with a later timestamp', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  const first = remote.getRows('tasks')[0];
  remote.put('tasks', { ...first, completed: true, completed_at: '2026-12-09T13:00:00.000Z', is_override: true, updated_at: '2026-12-09T13:00:00.000Z' });
  sqlite.prepare("UPDATE tasks SET updated_at='2026-12-10T13:00:00.000Z', sync_version=2 WHERE id=?").run(String(first.id));
  sqlite.prepare("INSERT INTO sync_queue VALUES ('tasks', ?, 'user', 2, '2026-12-10T13:00:00.000Z')").run(String(first.id));
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect((await listTasks(db, 'user', 'completed'))[0]).toMatchObject({ id: first.id, completed: true });
});

it('can reopen a standalone task after syncing a completion', async () => {
  await prepareRecurringTest();
  const id = await saveTask(db, ownerId, routineInput);
  await setTaskCompleted(db, ownerId, id, true);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await setTaskCompleted(db, 'user', id, false);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('tasks')[0].completed).toBe(false);
  expect(await listTasks(db, 'user', 'pending')).toHaveLength(1);
});

it('syncs changes to future snapshots even if edits happen within the same clock tick', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  const tasks = await listTasks(db, 'user');
  await saveRecurringTask(db, 'user', { ...tasks[2], title: 'Novo treino' }, { ...dailyRule, startDate: tasks[2].dueDate! }, 'following');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('tasks').filter((task) => String(task.due_date) >= '2026-12-11').every((task) => task.title === 'Novo treino')).toBe(true);
  expect((await listTasks(db, 'user')).filter((task) => task.dueDate! >= '2026-12-11').every((task) => task.title === 'Novo treino')).toBe(true);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('rolls back an invalid series edit without truncating the existing routine or queue', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const tasks = await listTasks(db, ownerId);
  const seriesBefore = sqlite.prepare('SELECT * FROM task_series').all();
  const queueBefore = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(saveRecurringTask(db, ownerId, tasks[2], { ...dailyRule, frequency: 'weekly', weekdays: [], startDate: tasks[2].dueDate! }, 'following'))
    .rejects.toThrow('dia da semana');
  expect(sqlite.prepare('SELECT * FROM task_series').all()).toEqual(seriesBefore);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queueBefore);
  expect(await listTasks(db, ownerId)).toEqual(tasks);
});

it('removes obsolete future dates after changing the repetition to selected weekdays', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const initial = await listTasks(db, ownerId);
  await saveRecurringTask(db, ownerId, initial[2], { ...dailyRule, frequency: 'weekly', weekdays: [1, 5], startDate: '2026-12-11' }, 'following');
  await refreshRecurringTasks(db, ownerId);
  expect((await listTasks(db, ownerId)).map((task) => task.dueDate)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14']);
});

it('upgrades an existing v2 archive and pending queue without dropping its history', async () => {
  const originalTransaction = db.withTransactionAsync.bind(db);
  jest.spyOn(db, 'withTransactionAsync').mockImplementationOnce(originalTransaction).mockRejectedValueOnce(new Error('before v3'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v3');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
  sqlite.prepare('INSERT INTO subjects (id, owner_id, name, color_id, updated_at, archived_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('archived-subject', ownerId, 'Semestre anterior', 'blue', '2026-12-01T12:00:00.000Z', '2026-12-01T12:00:00.000Z');
  sqlite.prepare('INSERT INTO tasks (id, owner_id, subject_id, title, due_date, color_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('previous-task', ownerId, 'archived-subject', 'Revisar', null, 'blue', '2026-12-01T12:00:00.000Z');
  sqlite.prepare('INSERT INTO sync_queue VALUES (?, ?, ?, ?, ?)').run('tasks', 'previous-task', ownerId, 1, '2026-12-01T12:00:00.000Z');
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(await listTasks(db, ownerId)).toEqual([expect.objectContaining({ id: 'previous-task', seriesId: null, subjectId: 'archived-subject' })]);
  expect(sqlite.prepare('SELECT id, subject_id, started_at, ended_at FROM subject_pauses').all()).toEqual([
    { id: 'archived-subject', subject_id: 'archived-subject', started_at: '2026-12-01T12:00:00.000Z', ended_at: null },
  ]);
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toHaveLength(2);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('catches up resumed occurrences if another device only receives the restoration days later', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Saúde', kind: 'everyday', colorId: 'green' });
  await saveRecurringTask(db, ownerId, { ...routineInput, subjectId }, { ...dailyRule, missedPolicy: 'close' });
  await setSubjectArchived(db, ownerId, subjectId, true);
  // This device receives a restoration on the 15th that happened on the 12th.
  sqlite.prepare('UPDATE subjects SET archived_at=NULL WHERE id=?').run(subjectId);
  sqlite.prepare('UPDATE subject_pauses SET ended_at=?, updated_at=? WHERE subject_id=?')
    .run(new Date('2026-12-12T10:00:00').toISOString(), new Date('2026-12-12T10:00:00').toISOString(), subjectId);
  jest.setSystemTime(new Date('2026-12-15T12:00:00'));
  await refreshRecurringTasks(db, ownerId);
  expect((await listTasks(db, ownerId)).map((task) => task.dueDate)).toEqual(['2026-12-09', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
  expect(await listTasks(db, ownerId, 'history')).toHaveLength(4);
});

it('creates, edits and soft-deletes free text notes without changing standalone task completion', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  const taskBefore = sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(taskId);
  const id = await saveTaskNote(db, ownerId, { taskId, text: 'Primeira etapa\nRevisei os exercícios.' });
  const original = (await listTaskNotes(db, ownerId, taskId))[0];
  expect(original).toMatchObject({ id, taskId, text: 'Primeira etapa\nRevisei os exercícios.' });
  await saveTaskNote(db, ownerId, { id, taskId, text: 'Concluí a revisão de hoje.' });
  expect(await listTaskNotes(db, ownerId, taskId)).toEqual([
    expect.objectContaining({ id, text: 'Concluí a revisão de hoje.', createdAt: original.createdAt }),
  ]);
  expect((await listTaskNotes(db, ownerId, taskId))[0].updatedAt > original.updatedAt).toBe(true);
  await deleteTaskNote(db, ownerId, id);
  expect(await listTaskNotes(db, ownerId, taskId)).toEqual([]);
  expect(sqlite.prepare('SELECT deleted_at FROM task_notes WHERE id=?').get(id)?.deleted_at).not.toBeNull();
  expect(sqlite.prepare('SELECT * FROM tasks WHERE id=?').get(taskId)).toEqual(taskBefore);
  expect(sqlite.prepare("SELECT version FROM sync_queue WHERE entity_type='task_notes' AND entity_id=?").get(id)).toEqual({ version: 3 });
});

it('keeps occurrence notes independent and does not change completion timestamps', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const tasks = await listTasks(db, ownerId);
  await setTaskCompleted(db, ownerId, tasks[0].id, true);
  const completed = (await listTasks(db, ownerId, 'completed'))[0];
  await saveTaskNote(db, ownerId, { taskId: tasks[0].id, text: 'Caminhei 30 minutos.' });
  await saveTaskNote(db, ownerId, { taskId: tasks[1].id, text: 'Quero aumentar o percurso.' });
  await refreshRecurringTasks(db, ownerId);
  expect(await listTaskNotes(db, ownerId, tasks[2].id)).toEqual([]);
  expect(await listTaskNotes(db, ownerId, tasks[0].id)).toHaveLength(1);
  expect(await listRoutineNotes(db, ownerId, tasks[0].recurrenceRootId!)).toHaveLength(2);
  expect((await listTasks(db, ownerId, 'completed'))[0].completedAt).toBe(completed.completedAt);
  expect(await listTasks(db, ownerId, 'completed')).toHaveLength(1);
  expect(await listTasks(db, ownerId, 'pending')).toHaveLength(6);
});

it('preserves a recorded occurrence on archiving and still shows its notes after explicit cancellation', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Saúde', kind: 'everyday', colorId: 'green' });
  await saveRecurringTask(db, ownerId, { ...routineInput, subjectId }, dailyRule);
  const tasks = await listTasks(db, ownerId);
  const recorded = tasks[2];
  const id = await saveTaskNote(db, ownerId, { taskId: recorded.id, text: 'Progresso registrado para esta ocorrência.' });
  await setSubjectArchived(db, ownerId, subjectId, true);
  expect((await listTasks(db, ownerId)).some((task) => task.id === recorded.id)).toBe(true);
  expect((await listTaskNotes(db, ownerId, recorded.id))[0].id).toBe(id);
  await stopRecurringTask(db, ownerId, recorded.id, 'only');
  expect((await listTasks(db, ownerId, 'pending')).some((task) => task.id === recorded.id)).toBe(false);
  expect(await listTasks(db, ownerId, 'history')).toEqual([
    expect.objectContaining({ id: recorded.id, status: 'cancelled' }),
  ]);
  expect(await listRoutineNotes(db, ownerId, recorded.recurrenceRootId!)).toEqual([
    expect.objectContaining({ id, taskId: recorded.id, taskCancelled: true, dueDate: recorded.dueDate }),
  ]);
  expect(await listTaskNotes(db, ownerId, recorded.id)).toHaveLength(1);
  await expect(saveTaskNote(db, ownerId, { taskId: recorded.id, text: 'Nova nota' })).rejects.toThrow('não está disponível');
});

it('rejects blank notes, notes on missing tasks and cross-owner access without writing extra queue entries', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  const anotherTaskId = await saveTask(db, ownerId, { ...routineInput, title: 'Outra atividade' });
  const id = await saveTaskNote(db, ownerId, { taskId, text: 'Registro privado' });
  const queueBefore = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(saveTaskNote(db, ownerId, { taskId, text: ' \n ' })).rejects.toThrow('Escreva uma anotação');
  await expect(saveTaskNote(db, ownerId, { taskId: 'missing', text: 'Nota' })).rejects.toThrow('não está disponível');
  await expect(saveTaskNote(db, 'other-owner', { taskId, text: 'Nota' })).rejects.toThrow('não está disponível');
  await expect(saveTaskNote(db, ownerId, { id, taskId: anotherTaskId, text: 'Mover indevidamente' })).rejects.toThrow('não está mais disponível');
  await deleteTaskNote(db, 'other-owner', id);
  expect(await listTaskNotes(db, 'other-owner', taskId)).toEqual([]);
  expect(await listTaskNotes(db, ownerId, taskId)).toEqual([expect.objectContaining({ text: 'Registro privado' })]);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queueBefore);
});

it('moves standalone notes exactly once when converting an activity into a routine', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  const id = await saveTaskNote(db, ownerId, { taskId, text: 'Comecei antes de transformar em rotina.' });
  const createdAt = (await listTaskNotes(db, ownerId, taskId))[0].createdAt;
  await saveRecurringTask(db, ownerId, { ...routineInput, id: taskId }, dailyRule);
  const occurrences = await listTasks(db, ownerId);
  expect(occurrences).toHaveLength(7);
  expect(await listTaskNotes(db, ownerId, occurrences[0].id)).toEqual([
    expect.objectContaining({ id, taskId: occurrences[0].id, createdAt }),
  ]);
  expect(await listTaskNotes(db, ownerId, occurrences[1].id)).toEqual([]);
  expect(sqlite.prepare('SELECT * FROM task_notes').all()).toHaveLength(1);
  expect(await listRoutineNotes(db, ownerId, occurrences[0].recurrenceRootId!)).toHaveLength(1);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('keeps notes attached to their original occurrence across edits to future repetition', async () => {
  await prepareRecurringTest();
  await saveRecurringTask(db, ownerId, routineInput, dailyRule);
  const tasks = await listTasks(db, ownerId);
  const id = await saveTaskNote(db, ownerId, { taskId: tasks[0].id, text: 'Registro da primeira ocorrência.' });
  await saveRecurringTask(db, ownerId, { ...tasks[2], title: 'Novo treino' }, { ...dailyRule, startDate: tasks[2].dueDate! }, 'following');
  const following = (await listTasks(db, ownerId)).find((task) => task.id === tasks[2].id)!;
  expect(await listRoutineNotes(db, ownerId, following.recurrenceRootId!)).toEqual([
    expect.objectContaining({ id, taskId: tasks[0].id }),
  ]);
  expect(await listTaskNotes(db, ownerId, following.id)).toEqual([]);
});

it('syncs notes after their parent task, retains them on guest login and receives remote edits', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  const id = await saveTaskNote(db, ownerId, { taskId, text: 'Anotação offline\ncom duas linhas.' });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  const noteUpload = remote.uploads.findIndex((item) => item.table === 'task_notes');
  expect(noteUpload).toBeGreaterThan(remote.uploads.findIndex((item) => item.table === 'tasks'));
  expect(remote.getRows('task_notes')[0]).toMatchObject({ id, task_id: taskId, user_id: 'user', text: 'Anotação offline\ncom duas linhas.' });
  expect(remote.getRows('task_notes')[0]).not.toHaveProperty('owner_id');
  const createdAt = (await listTaskNotes(db, 'user', taskId))[0].createdAt;
  remote.put('task_notes', { ...remote.getRows('task_notes')[0], text: 'Texto atualizado no outro aparelho.', updated_at: '2026-12-10T12:00:00.000Z' });
  await saveTaskNote(db, 'user', { id, taskId, text: 'Edição local anterior' });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await listTaskNotes(db, 'user', taskId)).toEqual([
    expect.objectContaining({ id, createdAt, text: 'Texto atualizado no outro aparelho.' }),
  ]);
  jest.setSystemTime(new Date('2026-12-11T12:00:00'));
  await deleteTaskNote(db, 'user', id);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await listTaskNotes(db, 'user', taskId)).toEqual([]);
  expect(remote.getRows('task_notes')[0].deleted_at).not.toBeNull();
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('merges notes written independently on two devices without replacing one another', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  const firstId = await saveTaskNote(db, ownerId, { taskId, text: 'Nota local' });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  const template = remote.getRows('task_notes')[0];
  remote.put('task_notes', { ...template, id: 'c3976c4e-c53c-4abb-bf09-9bd20bcf6682', text: 'Nota do outro aparelho' });
  const secondId = await saveTaskNote(db, 'user', { taskId, text: 'Outra nota local' });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(new Set((await listTaskNotes(db, 'user', taskId)).map((note) => note.id))).toEqual(
    new Set([firstId, secondId, 'c3976c4e-c53c-4abb-bf09-9bd20bcf6682']),
  );
});

it('clears account notes before their parents while leaving other owners data intact', async () => {
  await prepareRecurringTest();
  const taskId = await saveTask(db, ownerId, routineInput);
  await saveTaskNote(db, ownerId, { taskId, text: 'Nota a remover do cache' });
  const otherId = await saveTask(db, 'other-owner', routineInput);
  await saveTaskNote(db, 'other-owner', { taskId: otherId, text: 'Nota de outro usuário' });
  await clearOwnerData(db, ownerId);
  expect(await listTaskNotes(db, ownerId, taskId)).toEqual([]);
  expect(await listTaskNotes(db, 'other-owner', otherId)).toHaveLength(1);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('upgrades v3 with all existing tasks and sync entries preserved, without creating demo notes', async () => {
  const originalTransaction = db.withTransactionAsync.bind(db);
  jest.spyOn(db, 'withTransactionAsync').mockImplementationOnce(originalTransaction)
    .mockImplementationOnce(originalTransaction).mockRejectedValueOnce(new Error('before v4'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v4');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 });
  sqlite.prepare("INSERT INTO tasks(id,owner_id,title,description,color_id,updated_at) VALUES(?,?,?,?,?,?)").run('old-task',ownerId,'Antiga','','blue','2026-12-01');
  const tasksBefore = sqlite.prepare('SELECT * FROM tasks').all();
  const queueBefore = sqlite.prepare('SELECT * FROM sync_queue').all();
  const originalExec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(originalExec).mockImplementationOnce(async () => {
    sqlite.exec('CREATE TABLE task_notes (id TEXT PRIMARY KEY)');
    throw new Error('interrupted v4');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v4');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 });
  expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name='task_notes'").all()).toEqual([]);
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM tasks').all()).toEqual(tasksBefore.map((task) => ({ ...task, reminder_minutes: null, custom_color: null })));
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual(queueBefore);
  expect(sqlite.prepare('SELECT * FROM task_notes').all()).toEqual([]);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 18 });
});

it('stores titled class notes independently for each discipline and preserves text formatting on edit', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Matemática', colorId: 'blue' });
  const otherId = await saveSubject(db, ownerId, { name: 'Trabalho', colorId: 'green', kind: 'everyday' });
  const content = 'Aula de funções\n\n    f(x) = x + 1\n';
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula 1', content });
  await saveSubjectNote(db, ownerId, { subjectId: otherId, title: 'Reunião', content: 'Anotações do trabalho' });
  const first = (await listSubjectNotes(db, ownerId, subjectId))[0];
  expect(first).toMatchObject({ id, title: 'Aula 1', content, subjectId });
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Aula 1 revisada', content: `${content}Exercícios: 1 a 5.` });
  expect(await getSubjectNote(db, ownerId, id)).toMatchObject({ title: 'Aula 1 revisada', createdAt: first.createdAt, content: `${content}Exercícios: 1 a 5.` });
  expect(await listSubjectNotes(db, ownerId, otherId)).toHaveLength(1);
  await deleteSubjectNote(db, ownerId, id);
  expect(await listSubjectNotes(db, ownerId, subjectId)).toEqual([]);
  expect(await getSubjectNote(db, ownerId, id)).toBeNull();
  expect(sqlite.prepare('SELECT content, deleted_at FROM subject_notes WHERE id=?').get(id)).toMatchObject({ content: `${content}Exercícios: 1 a 5.`, deleted_at: expect.any(String) });
  expect(sqlite.prepare("SELECT version FROM sync_queue WHERE entity_type='subject_notes' AND entity_id=?").get(id)).toEqual({ version: 3 });
});

it('keeps a discipline notebook accessible and editable through archive and restore', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'História', colorId: 'orange' });
  await saveScheduleSlot(db, ownerId, { subjectId, weekday: 1, startTime: '08:00', endTime: '09:00' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula de hoje', content: 'Revolução Industrial' });
  await setSubjectArchived(db, ownerId, subjectId, true);
  expect(await getSubject(db, ownerId, subjectId)).toMatchObject({ archivedAt: expect.any(String), schedule: [expect.objectContaining({ weekday: 1 })] });
  expect(await listSubjectNotes(db, ownerId, subjectId)).toHaveLength(1);
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Resumo revisado', content: 'Conteúdo preservado após arquivamento' });
  await setSubjectArchived(db, ownerId, subjectId, false);
  expect(await getSubjectNote(db, ownerId, id)).toMatchObject({ title: 'Resumo revisado', content: 'Conteúdo preservado após arquivamento' });
  expect(await getSubject(db, 'other-owner', subjectId)).toBeNull();
});

it('rejects invalid or cross-owner class notes without moving a note between subjects or changing the queue', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Matemática', colorId: 'blue' });
  const otherId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Privada', content: 'Conteúdo da aula' });
  const before = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  await expect(saveSubjectNote(db, ownerId, { subjectId, title: ' ', content: 'Texto' })).rejects.toThrow('título');
  await expect(saveSubjectNote(db, 'other-owner', { subjectId, title: 'Texto', content: '' })).rejects.toThrow('disciplina');
  await expect(saveSubjectNote(db, ownerId, { id, subjectId: otherId, title: 'Mover', content: '' })).rejects.toThrow('nesta disciplina');
  await deleteSubjectNote(db, 'other-owner', id);
  expect(await getSubjectNote(db, 'other-owner', id)).toBeNull();
  expect(await listSubjectNotes(db, 'other-owner', subjectId)).toEqual([]);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(before);
  expect(await getSubjectNote(db, ownerId, id)).toMatchObject({ subjectId, title: 'Privada' });
});

it('syncs class notes after the discipline, migrates visitor data and restores the notebook on another device', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Matemática', colorId: 'blue' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula offline', content: 'Texto\ncom quebras de linha' });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.uploads.findIndex((item) => item.table === 'subject_notes')).toBeGreaterThan(remote.uploads.findIndex((item) => item.table === 'subjects'));
  expect(remote.getRows('subject_notes')[0]).toMatchObject({ id, subject_id: subjectId, user_id: 'user', content: 'Texto\ncom quebras de linha' });
  const initial = await getSubjectNote(db, 'user', id);
  await clearOwnerData(db, 'user');
  expect(await getSubjectNote(db, 'user', id)).toBeNull();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', id)).toEqual(initial);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  await deleteSubjectNote(db, 'user', id);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subject_notes')[0].deleted_at).not.toBeNull();
  expect(await listSubjectNotes(db, 'user', subjectId)).toEqual([]);
});

it('migrates v5 legacy notes and syncs formatted blocks, nested content and checked state with a searchable preview', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  // Stop the initial setup just before v6 to stage data from the released schema.
  const saveMigration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 5; version++) saveMigration.mockImplementationOnce(transaction);
  saveMigration.mockRejectedValueOnce(new Error('before v6'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v6');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const content = '# Título literal\n\n    Dúvida sobre meiose\n';
  sqlite.prepare(`INSERT INTO subject_notes (id, owner_id, subject_id, title, content, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run('old-note', ownerId, subjectId, 'Genética', content,
    '2026-12-12T12:00:00.000Z', '2026-12-12T12:00:00.000Z');

  await migrateDatabase(db);
  const legacy = await getSubjectNote(db, ownerId, 'old-note');
  expect(legacy).toMatchObject({ id: 'old-note', subjectId, content });
  expect(legacy?.document).toBeUndefined();
  let index = 0;
  const document = textNoteDocument(legacy!.content, () => `legacy-${++index}`);
  expect(noteDocumentText(document)).toBe(content);
  expect(document.blocks[0].type).toBe('paragraph');
  expect(noteBlockText(document.blocks[0])).toBe('# Título literal');
  const blocks: NoteDocument['blocks'] = [{
    id: 'check', type: 'checkListItem',
    props: { checked: true, textAlignment: 'left', textColor: 'default', backgroundColor: 'default' },
    content: [{ type: 'text', styles: { bold: true }, text: 'Revisar capítulos' }],
    children: document.blocks,
  }];
  const rich: NoteDocument = { version: 1, blocks };
  await saveSubjectNote(db, ownerId, { id: 'old-note', subjectId, title: 'Genética', document: rich });
  const preview = `Revisar capítulos\n${content}`;
  expect(await listSubjectNotes(db, ownerId, subjectId)).toEqual([
    expect.objectContaining({ id: 'old-note', content: preview, createdAt: legacy!.createdAt }),
  ]);
  await expect(saveSubjectNote(db, ownerId, {
    id: 'old-note', subjectId, title: 'Genética', content: 'Sobrescrever com texto simples',
  })).rejects.toThrow('editor de blocos');
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subject_notes')[0]).toMatchObject({ content: preview, document_json: JSON.stringify(rich) });
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', 'old-note')).toMatchObject({ document: rich, content: preview });
});

it('migrates v6 notes and their queue to v7 atomically and can retry an interrupted migration', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 6; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v7'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v7');
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const document = textNoteDocument('Resumo anterior', () => 'block');
  sqlite.prepare(`INSERT INTO subject_notes (id,owner_id,subject_id,title,content,document_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run('legacy', ownerId, subjectId, 'Anterior', 'Resumo anterior',
    JSON.stringify(document), '2026-12-12', '2026-12-12');
  const queue = sqlite.prepare('SELECT * FROM sync_queue').all();
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('ALTER TABLE subject_notes ADD COLUMN parent_note_id TEXT');
    throw new Error('interrupted v7');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v7');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 });
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(await getSubjectNote(db, ownerId, 'legacy')).toMatchObject({ parentNoteId: null, document });
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual(queue);
});

it('preserves nested pages and internal links through sync, renaming and deletion of an ancestor', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Genética', content: '' });
  const child = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Meiose', content: 'Resumo' });
  const grandchild = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: child, title: 'Exercícios', content: '' });
  const otherSubject = await saveSubject(db, ownerId, { name: 'Química', colorId: 'blue' });
  const document = textNoteDocument('', () => 'reference');
  document.blocks[0].content = [{ type: 'link', href: noteLink(child), content: [{ type: 'text', text: 'Meiose', styles: {} }] }];
  const source = await saveSubjectNote(db, ownerId, { subjectId: otherSubject, title: 'Ligações', document });
  const pages = await listSubjectNotes(db, ownerId, subjectId);
  expect(noteChildren(pages, null).map((note) => note.id)).toEqual([parent]);
  expect(noteChildren(pages, parent).map((note) => note.id)).toEqual([child]);
  expect(noteAncestors(pages, pages.find((note) => note.id === grandchild)!).map((note) => note.id)).toEqual([parent, child]);
  expect(internalNoteId(noteLink(child))).toBe(child);
  expect(isNoteLink(noteLink(child))).toBe(true);
  expect(isNoteLink('javascript:alert(1)')).toBe(false);
  expect(internalNoteId('meucronograma://notes/secret?owner=another')).toBeNull();
  expect(readNoteDocument(JSON.stringify(document))).toEqual(document);
  expect(await listNoteLinkTargets(db, 'someone-else')).toEqual([]);
  expect(await listNoteLinkTargets(db, ownerId)).toContainEqual({ id: source, title: 'Ligações', subjectName: 'Química' });

  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', child)).toMatchObject({ parentNoteId: parent });
  expect(await getSubjectNote(db, 'user', source)).toMatchObject({ document });
  await saveSubjectNote(db, 'user', { id: child, subjectId, title: 'Meiose revisada', content: 'Resumo' });
  expect(await getSubjectNote(db, 'user', child)).toMatchObject({ parentNoteId: parent, title: 'Meiose revisada' });
  await deleteSubjectNote(db, 'user', parent);
  const surviving = await listSubjectNotes(db, 'user', subjectId);
  expect(noteChildren(surviving, null).map((note) => note.id)).toEqual([child]);
  expect(noteChildren(surviving, child).map((note) => note.id)).toEqual([grandchild]);
  expect(await getSubjectNote(db, 'user', source)).toMatchObject({ document });
});

it('rejects invalid parents and keeps children visible when remote parents are missing or form a cycle', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const otherSubject = await saveSubject(db, ownerId, { name: 'Química', colorId: 'blue' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Genética', content: '' });
  await expect(saveSubjectNote(db, ownerId, { subjectId: otherSubject, parentNoteId: parent, title: 'Outra', content: '' })).rejects.toThrow('principal');
  await expect(saveSubjectNote(db, 'other', { subjectId, parentNoteId: parent, title: 'Outra', content: '' })).rejects.toThrow();
  await expect(saveSubjectNote(db, ownerId, { id: parent, subjectId, parentNoteId: parent, title: 'Genética', content: '' })).rejects.toThrow('vínculo');
  const child = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Meiose', content: '' });
  sqlite.prepare('UPDATE subject_notes SET parent_note_id=? WHERE id=?').run(child, parent);
  const pages = await listSubjectNotes(db, ownerId, subjectId);
  expect(noteChildren(pages, null)).toHaveLength(2);
  expect(noteAncestors(pages, pages[0])).toEqual([]);
  sqlite.prepare('UPDATE subject_notes SET parent_note_id=? WHERE id=?').run('not-yet-synced', parent);
  expect(noteChildren(await listSubjectNotes(db, ownerId, subjectId), null).map((note) => note.id)).toEqual([parent]);
});

it('migrates v7 favorites support atomically while preserving documents, hierarchy and pending sync', async () => {
  const transaction = db.withTransactionAsync.bind(db);
  const migration = jest.spyOn(db, 'withTransactionAsync');
  for (let version = 2; version <= 7; version++) migration.mockImplementationOnce(transaction);
  migration.mockRejectedValueOnce(new Error('before v8'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v8');
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const parent = 'legacy-parent';
  const document = textNoteDocument('Resumo anterior', () => 'block');
  const child = 'legacy-child';
  const insert = sqlite.prepare(`INSERT INTO subject_notes
    (id,owner_id,subject_id,title,content,document_json,parent_note_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`);
  insert.run(parent, ownerId, subjectId, 'Genética', '', null, null, '2026-12-12', '2026-12-12');
  insert.run(child, ownerId, subjectId, 'Meiose', 'Resumo anterior', JSON.stringify(document), parent, '2026-12-12', '2026-12-12');
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const exec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(exec).mockImplementationOnce(async () => {
    sqlite.exec('ALTER TABLE subject_notes ADD COLUMN favorited_at TEXT');
    throw new Error('interrupted v8');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v8');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 7 });
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(await getSubjectNote(db, ownerId, child)).toMatchObject({ parentNoteId: parent, favoritedAt: null, document });
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
});

it('syncs favorites, preserves them through content edits and searches nested and archived notebooks', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const parent = await saveSubjectNote(db, ownerId, { subjectId, title: 'Genética', content: '' });
  const child = await saveSubjectNote(db, ownerId, { subjectId, parentNoteId: parent, title: 'Meiose', content: 'Divisão celular' });
  await setSubjectNoteFavorite(db, ownerId, child, true);
  await saveSubjectNote(db, ownerId, { id: child, subjectId, title: 'Meiose revisada', content: 'Cromossomos e divisão celular' });
  await expect(setSubjectNoteFavorite(db, 'other-owner', child, false)).rejects.toThrow('conta');
  await setSubjectArchived(db, ownerId, subjectId, true);
  const pages = await listNotebookNotes(db, ownerId);
  expect(filterNotebookNotes(pages, 'BIOLOGIA divisao', true)).toEqual([
    expect.objectContaining({ id: child, parentNoteId: parent, favoritedAt: expect.any(String), subjectArchivedAt: expect.any(String) }),
  ]);
  expect(filterNotebookNotes(pages, 'genetica')).toHaveLength(1);
  expect(await listNotebookNotes(db, 'other-owner')).toEqual([]);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(filterNotebookNotes(await listNotebookNotes(db, 'user'), '', true).map((note) => note.id)).toEqual([child]);
  await setSubjectNoteFavorite(db, 'user', child, false);
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(remote.getRows('subject_notes').find((note) => note.id === child)?.favorited_at).toBeNull();
  expect(filterNotebookNotes(await listNotebookNotes(db, 'user'), '', true)).toEqual([]);
  await deleteSubjectNote(db, 'user', child);
  expect(filterNotebookNotes(await listNotebookNotes(db, 'user'), 'divisao')).toEqual([]);
});

it('preserves tables through local saves, history restore, sync and ZIP restore with cell links remapped', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Tabelas', colorId: 'blue' });
  const target = await saveSubjectNote(db, ownerId, { subjectId, title: 'Referência', content: 'Destino' });
  const document: NoteDocument = { version: 1, blocks: [{ id: 'grid', type: 'table', props: { textColor: 'default' }, children: [],
    content: { type: 'tableContent', headerRows: 1, columnWidths: [150, 160], rows: [
      { cells: [[{ type: 'text', text: 'Tema', styles: { bold: true } }], [{ type: 'text', text: 'Estado', styles: {} }]] },
      { cells: [[{ type: 'link', href: noteLink(target), content: [{ type: 'text', text: 'Citologia', styles: { italic: true } }] }],
        [{ type: 'text', text: 'Pendente', styles: {} }]] },
    ] } }] };
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Comparação', document });
  expect(filterNotebookNotes(await listNotebookNotes(db, ownerId), 'citologia pendente').map((note) => note.id)).toEqual([id]);
  expect(await listNoteBacklinks(db, ownerId, target)).toMatchObject([{ id }]);
  const original = (await listNoteVersions(db, ownerId, id))[0];
  const edited = readNoteDocument(JSON.stringify(document));
  if (edited.blocks[0].type !== 'table') throw new Error('Expected table');
  edited.blocks[0].content.rows[1].cells[1] = [{ type: 'text', text: 'Concluído', styles: {} }];
  await saveSubjectNote(db, ownerId, { id, subjectId, title: 'Comparação', document: edited });
  const current = (await getSubjectNote(db, ownerId, id))!;
  await restoreNoteVersion(db, ownerId, id, original.id, current.updatedAt);
  expect((await getSubjectNote(db, ownerId, id))!.document).toEqual(document);
  const remote = createRemoteStore({ pageCap: 1 });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect((await getSubjectNote(db, 'user', id))!.document).toEqual(document);
  const store = memoryBackupIO();
  const backup = await createLocalBackup(db, 'user', undefined, store.io);
  store.select(backup.key);
  const preview = (await inspectLocalBackup(undefined, store.io))!;
  await restoreLocalBackup(db, 'copy', preview);
  const restored = await listNotebookNotes(db, 'copy');
  const restoredTarget = restored.find((note) => note.title === 'Referência')!;
  const restoredTable = (await getSubjectNote(db, 'copy', restored.find((note) => note.title === 'Comparação')!.id))!;
  expect(linkedNoteIds(restoredTable.document!)).toEqual(new Set([restoredTarget.id]));
  expect(restoredTable.content).toBe('Tema\tEstado\nCitologia\tPendente');
  expect((await listNoteVersions(db, 'copy', restoredTable.id)).length).toBeGreaterThan(1);
  expect(await getSubjectNote(db, 'wrong-owner', restoredTable.id)).toBeNull();
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  await preview.dispose(); await backup.dispose();
});

it('adds an incoming reference atomically, preserves the destination and its history, and rejects another owner', async () => {
  await migrateDatabase(db);
  const subjectId = await saveSubject(db, ownerId, { name: 'Matéria', colorId: 'blue' });
  const sourceId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Origem', content: 'Texto fonte' });
  const destinationId = await saveSubjectNote(db, ownerId, { subjectId, title: 'Destino', content: 'Conteúdo preservado' });
  expect(await appendIncomingNoteReference(db, ownerId, sourceId, destinationId)).toBe(true);
  const result = (await getSubjectNote(db, ownerId, destinationId))!;
  expect(result.content).toBe('Conteúdo preservado\nOrigem');
  expect(linkedNoteIds(result.document!)).toEqual(new Set([sourceId]));
  expect(await listNoteVersions(db, ownerId, destinationId)).toContainEqual(expect.objectContaining({ content: 'Conteúdo preservado' }));
  expect(await appendIncomingNoteReference(db, ownerId, sourceId, destinationId)).toBe(false);
  await expect(appendIncomingNoteReference(db, 'other-owner', sourceId, destinationId)).rejects.toThrow('não está disponível');
  expect((await getSubjectNote(db, ownerId, destinationId))!.content).toBe(result.content);
});

it('derives backlinks from nested links once per source, with current titles and owner isolation', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Biologia', colorId: 'green' });
  const otherSubject = await saveSubject(db, ownerId, { name: 'Química', colorId: 'blue' });
  const target = await saveSubjectNote(db, ownerId, { subjectId, title: 'Genética', content: '' });
  const sourceDoc = textNoteDocument('', () => 'source');
  sourceDoc.blocks[0].content = [{ type: 'link', href: noteLink(target), content: [{ type: 'text', text: 'Referência', styles: {} }] }];
  sourceDoc.blocks[0].children = [{ ...sourceDoc.blocks[0], id: 'nested', children: [] }];
  expect([...linkedNoteIds(sourceDoc)]).toEqual([target]);
  const source = await saveSubjectNote(db, ownerId, { subjectId: otherSubject, title: 'Texto que cita', document: sourceDoc });
  await saveSubjectNote(db, ownerId, { subjectId, title: 'Endereço escrito', content: noteLink(target) });
  const unsupported = await saveSubjectNote(db, ownerId, { subjectId, title: 'Outra versão', content: '' });
  sqlite.prepare('UPDATE subject_notes SET document_json=? WHERE id=?').run('{"version":999}', unsupported);
  expect(await listNoteBacklinks(db, ownerId, target)).toEqual([{ id: source, title: 'Texto que cita', subjectName: 'Química' }]);
  expect(await listNoteBacklinks(db, 'other-owner', target)).toEqual([]);
  await saveSubjectNote(db, ownerId, { id: source, subjectId: otherSubject, title: 'Nome novo', document: sourceDoc });
  expect(await listNoteBacklinks(db, ownerId, target)).toEqual([{ id: source, title: 'Nome novo', subjectName: 'Química' }]);
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  await clearOwnerData(db, 'user');
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await listNoteBacklinks(db, 'user', target)).toEqual([{ id: source, title: 'Nome novo', subjectName: 'Química' }]);
  await saveSubjectNote(db, 'user', { id: source, subjectId: otherSubject, title: 'Nome novo', document: textNoteDocument('Sem link', () => 'plain') });
  expect(await listNoteBacklinks(db, 'user', target)).toEqual([]);
  await saveSubjectNote(db, 'user', { id: source, subjectId: otherSubject, title: 'Nome novo', document: sourceDoc });
  await deleteSubjectNote(db, 'user', target);
  expect(await listNoteBacklinks(db, 'user', target)).toEqual([]);
});

it('builds an outline in document order using stable heading IDs and levels, including nested headings', () => {
  const document = textNoteDocument('Primeiro\nTexto\nSegundo\n', (() => { let id = 0; return () => String(++id); })());
  document.blocks[0] = { id: '1', type: 'heading', props: { level: 1, backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
    content: [{ type: 'text', text: 'Primeiro', styles: {} }], children: [] };
  document.blocks[1].children = [{ id: '3', type: 'heading', props: { level: 3, backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
    content: [{ type: 'text', text: 'Segundo', styles: {} }], children: [] }];
  document.blocks.splice(2, 1);
  expect(noteHeadings(document)).toEqual([{ id: '1', title: 'Primeiro', level: 1 }, { id: '3', title: 'Segundo', level: 3 }]);
  document.blocks[0].content = [{ type: 'text', text: 'Revisado', styles: { bold: true } }];
  document.blocks[1].children = [];
  expect(noteHeadings(document)).toEqual([{ id: '1', title: 'Revisado', level: 1 }]);
});

it('resolves concurrent edits of a class note using the existing last-edit-wins policy', async () => {
  await prepareRecurringTest();
  const subjectId = await saveSubject(db, ownerId, { name: 'Matemática', colorId: 'blue' });
  const id = await saveSubjectNote(db, ownerId, { subjectId, title: 'Aula', content: 'Inicial' });
  const remote = createRemoteStore();
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  remote.put('subject_notes', { ...remote.getRows('subject_notes')[0], content: 'Revisão remota mais recente', updated_at: '2026-12-10T12:00:00.000Z' });
  await saveSubjectNote(db, 'user', { id, subjectId, title: 'Aula', content: 'Revisão local anterior' });
  await synchronizeAccount(db, 'user', ownerId, remote.client);
  expect(await getSubjectNote(db, 'user', id)).toMatchObject({ content: 'Revisão remota mais recente' });
  expect(sqlite.prepare('SELECT * FROM sync_queue').all()).toEqual([]);
});

it('migrates v4 to v5 without losing activities, progress notes or pending sync entries, and can retry a failure', async () => {
  const originalTransaction = db.withTransactionAsync.bind(db);
  jest.spyOn(db, 'withTransactionAsync').mockImplementationOnce(originalTransaction)
    .mockImplementationOnce(originalTransaction).mockImplementationOnce(originalTransaction)
    .mockRejectedValueOnce(new Error('before v5'));
  await expect(migrateDatabase(db)).rejects.toThrow('before v5');
  const subjectId = await saveSubject(db, ownerId, { name: 'Existente', colorId: 'blue' });
  const taskId = 'old-task';
  sqlite.prepare("INSERT INTO tasks(id,owner_id,subject_id,title,description,color_id,updated_at) VALUES(?,?,?,?,?,?,?)").run(taskId,ownerId,subjectId,'Antiga','','blue','2026-12-01');
  await saveTaskNote(db, ownerId, { taskId, text: 'Andamento existente' });
  const tasks = sqlite.prepare('SELECT * FROM tasks').all();
  const notes = sqlite.prepare('SELECT * FROM task_notes').all();
  const queue = sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all();
  const originalExec = db.execAsync.bind(db);
  jest.spyOn(db, 'execAsync').mockImplementationOnce(originalExec).mockImplementationOnce(async () => {
    sqlite.exec('CREATE TABLE subject_notes (id TEXT PRIMARY KEY)');
    throw new Error('interrupted v5');
  });
  await expect(migrateDatabase(db)).rejects.toThrow('interrupted v5');
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 });
  await migrateDatabase(db);
  await migrateDatabase(db);
  expect(sqlite.prepare('SELECT * FROM tasks').all()).toEqual(tasks.map((task) => ({ ...task, reminder_minutes: null, custom_color: null })));
  expect(sqlite.prepare('SELECT * FROM task_notes').all()).toEqual(notes);
  expect(sqlite.prepare('SELECT * FROM sync_queue ORDER BY entity_id').all()).toEqual(queue);
  expect(await listSubjectNotes(db, ownerId, subjectId)).toEqual([]);
  expect(sqlite.prepare('PRAGMA user_version').get()).toEqual({ user_version: 18 });
});
