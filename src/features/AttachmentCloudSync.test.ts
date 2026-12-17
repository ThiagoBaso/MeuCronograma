/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrateDatabase } from '@/data/database';
import { saveSubject, clearOwnerData } from '@/data/repositories';
import { saveSubjectNote } from '@/data/subjectNotes';
import { registerNoteAttachment, getNoteAttachment, assertNoUnsyncedAttachments } from '@/data/noteAttachments';
import { cacheAttachmentMetadata, attachmentTransferStatus } from '@/data/attachmentTransfers';
import { synchronizeAccount } from '@/data/sync';
import { createRemoteStore } from '@/data/testing/remoteStore';
import { synchronizeAttachmentFiles } from './attachmentCloudSync';
import type { AttachmentTransferIO } from './attachmentTransferIO.types';

jest.mock('@/data/supabase', () => ({ supabase: null }));
jest.mock('./attachmentTransferIO', () => ({ attachmentTransferIO: {} }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digest: async (_algorithm: string, bytes: Uint8Array) => Uint8Array.from(require('node:crypto').createHash('sha256').update(bytes).digest()).buffer,
}));

const databases: DatabaseSync[] = [];
afterEach(() => { for (const sqlite of databases.splice(0)) sqlite.close(); });
async function database() {
  const sqlite = new DatabaseSync(':memory:'); databases.push(sqlite);
  const db = {
    execAsync: async (sql: string) => { sqlite.exec(sql); },
    getFirstAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).all(...params),
    runAsync: async (sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).run(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN'); try { await task(); sqlite.exec('COMMIT'); } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  } as unknown as SQLiteDatabase;
  await migrateDatabase(db);
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const io: AttachmentTransferIO = {
    async size(key) { return files.get(key)?.length ?? null; },
    async read(key) { const value = files.get(key); if (!value) throw new Error('Arquivo ausente'); return value; },
    async write(key, bytes) { files.set(key, new Uint8Array(bytes)); },
  };
  return { db, sqlite, io, files };
}

function cloud(owner: string) {
  const remote = createRemoteStore({ pageCap: 2, beforePage: (_table, after) => {
    if (after === '') throw new Error('Postgres UUID cursors cannot be empty');
  } });
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  let failAfterUpload = false;
  let corruptDownloads = false;
  Object.assign(remote.client, {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner } } }, error: null }) },
    storage: { from: () => ({
      async upload(key: string, data: ArrayBuffer) {
        if (objects.has(key)) return { error: { statusCode: '409', message: 'already exists' } };
        objects.set(key, new Uint8Array(data));
        if (failAfterUpload) throw new Error('Conexão interrompida após gravar');
        return { error: null };
      },
      async download(key: string) {
        const bytes = objects.get(key);
        return bytes ? { data: new Blob([corruptDownloads ? new Uint8Array(bytes.length) : bytes]), error: null }
          : { data: null, error: { message: 'not found' } };
      },
    }) },
  });
  return { ...remote, objects, interrupt: () => { failAfterUpload = true; }, corrupt: (enabled: boolean) => { corruptDownloads = enabled; } };
}

async function attachment(local: Awaited<ReturnType<typeof database>>, owner: string) {
  const subjectId = await saveSubject(local.db, owner, { name: 'Teste', colorId: 'blue' });
  const noteId = await saveSubjectNote(local.db, owner, { subjectId, title: 'Nota', content: 'Arquivo preservado' });
  const id = randomUUID(); const key = `${id}.pdf`; const bytes = new Uint8Array([1, 3, 5, 7]);
  local.files.set(key, bytes);
  await registerNoteAttachment(local.db, owner, { id, noteId, storageKey: key, name: 'a.pdf', mimeType: 'application/pdf', size: bytes.length });
  return { id, key, bytes, noteId };
}

it('uploads and recovers identical bytes on another SQLite client, caches them and allows logout after cloud verification', async () => {
  const owner = randomUUID(); const source = await database(); const target = await database(); const remote = cloud(owner);
  const file = await attachment(source, owner);
  await expect(assertNoUnsyncedAttachments(source.db, owner)).rejects.toThrow('aparelho');
  await synchronizeAccount(source.db, owner, owner, remote.client);
  await synchronizeAttachmentFiles(source.db, owner, remote.client, source.io);
  expect((await attachmentTransferStatus(source.db, owner)).pending).toBe(0);
  expect(remote.objects.get(`${owner}/${file.id}`)).toEqual(file.bytes);
  await synchronizeAccount(target.db, owner, owner, remote.client);
  await synchronizeAttachmentFiles(target.db, owner, remote.client, target.io);
  const restored = await getNoteAttachment(target.db, owner, file.id);
  expect(target.files.get(restored.storageKey)).toEqual(file.bytes);
  await expect(getNoteAttachment(target.db, randomUUID(), file.id)).rejects.toThrow();
  await clearOwnerData(source.db, owner);
  expect(remote.objects.size).toBe(1);
  expect(target.files.get(restored.storageKey)).toEqual(file.bytes);
});

it('retries an upload whose acknowledgment was lost without overwriting the immutable object', async () => {
  const owner = randomUUID(); const local = await database(); const remote = cloud(owner); const file = await attachment(local, owner);
  remote.interrupt();
  await expect(synchronizeAttachmentFiles(local.db, owner, remote.client, local.io)).rejects.toThrow('interrompida');
  expect((await attachmentTransferStatus(local.db, owner)).pending).toBe(1);
  await synchronizeAttachmentFiles(local.db, owner, remote.client, local.io);
  expect(remote.objects.size).toBe(1);
  expect(remote.objects.get(`${owner}/${file.id}`)).toEqual(file.bytes);
  expect((await attachmentTransferStatus(local.db, owner)).pending).toBe(0);
});

it('rejects corrupt cloud bytes, keeps the local original pending and succeeds after retry', async () => {
  const owner = randomUUID(); const local = await database(); const remote = cloud(owner); const file = await attachment(local, owner);
  remote.corrupt(true);
  await expect(synchronizeAttachmentFiles(local.db, owner, remote.client, local.io)).rejects.toThrow('integridade');
  expect(local.files.get(file.key)).toEqual(file.bytes);
  await expect(assertNoUnsyncedAttachments(local.db, owner)).rejects.toThrow();
  remote.corrupt(false);
  await synchronizeAttachmentFiles(local.db, owner, remote.client, local.io);
  await expect(assertNoUnsyncedAttachments(local.db, owner)).resolves.toBeUndefined();
});

it('repairs a damaged cache and rejects metadata that reuses another local owner attachment ID', async () => {
  const owner = randomUUID(); const local = await database(); const remote = cloud(owner); const file = await attachment(local, owner);
  await synchronizeAttachmentFiles(local.db, owner, remote.client, local.io);
  local.files.set(file.key, new Uint8Array([0]));
  await synchronizeAttachmentFiles(local.db, owner, remote.client, local.io);
  expect(local.files.get(file.key)).toEqual(file.bytes);
  await expect(cacheAttachmentMetadata(local.db, randomUUID(), { id: file.id, user_id: 'wrong-owner', note_id: file.noteId,
    name: 'a.pdf', mime_type: 'application/pdf', byte_size: 4, sha256: createHash('sha256').update(file.bytes).digest('hex'), created_at: new Date().toISOString() })).rejects.toThrow('inválidos');
});

it('keeps guest files local and stops when the account changes before network work', async () => {
  const owner = randomUUID(); const local = await database(); const remote = cloud(owner); await attachment(local, owner);
  await synchronizeAttachmentFiles(local.db, 'guest:local', remote.client, local.io);
  expect(remote.objects.size).toBe(0);
  await expect(synchronizeAttachmentFiles(local.db, owner, remote.client, local.io, () => { throw new Error('Conta mudou'); })).rejects.toThrow('Conta mudou');
  expect(remote.objects.size).toBe(0);
});
