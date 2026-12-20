import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { nextUpdatedAt } from './time';
import { readNoteDocument, textNoteDocument, type NoteDocument } from '@/types/noteDocument';

export type NoteVersionKind = 'automatic' | 'manual' | 'before_delete' | 'before_restore' | 'restored' | 'before_sync';
export type NoteVersion = {
  id: string; noteId: string; title: string; content: string; createdAt: string;
  noteUpdatedAt: string; kind: NoteVersionKind;
};
export type NoteVersionDocument = NoteVersion & { document: NoteDocument };
export type NoteSnapshot = {
  id: string; title: string; content: string; document_json?: string | null; updated_at: string;
};
type VersionRow = {
  id: string; note_id: string; title: string; content: string; document_json: string | null;
  created_at: string; note_updated_at: string; kind: NoteVersionKind;
};
const metadata = (row: VersionRow): NoteVersion => ({
  id: row.id, noteId: row.note_id, title: row.title, content: row.content,
  createdAt: row.created_at, noteUpdatedAt: row.note_updated_at, kind: row.kind,
});

// The caller holds the local write transaction. Snapshots are never overwritten.
export async function recordNoteVersion(
  db: SQLiteDatabase, ownerId: string, note: NoteSnapshot, kind: NoteVersionKind, force = false,
): Promise<string | null> {
  const latest = await db.getFirstAsync<VersionRow>(
    `SELECT * FROM subject_note_versions WHERE owner_id=? AND note_id=? AND deleted_at IS NULL
     ORDER BY created_at DESC, id DESC LIMIT 1`, ownerId, note.id,
  );
  if (latest && latest.title === note.title && latest.content === note.content
    && latest.document_json === (note.document_json ?? null)) return latest.id;
  if (!force && latest && Date.now() - Date.parse(latest.created_at) < 5 * 60 * 1000) return null;
  const id = randomUUID();
  const createdAt = nextUpdatedAt(latest?.created_at);
  await db.runAsync(
    `INSERT INTO subject_note_versions
       (id, owner_id, note_id, title, content, document_json, note_updated_at, kind, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, ownerId, note.id, note.title, note.content, note.document_json ?? null, note.updated_at, kind, createdAt, createdAt,
  );
  await queueSync(db, 'subject_note_versions', id, ownerId, 1);
  return id;
}

export async function listNoteVersions(db: SQLiteDatabase, ownerId: string, noteId: string): Promise<NoteVersion[]> {
  const rows = await db.getAllAsync<VersionRow>(
    `SELECT v.id,v.note_id,v.title,v.content,v.created_at,v.note_updated_at,v.kind
     FROM subject_note_versions v JOIN subject_notes n ON n.id=v.note_id AND n.owner_id=v.owner_id
     JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE v.owner_id=? AND v.note_id=? AND v.deleted_at IS NULL AND n.deleted_at IS NULL AND s.deleted_at IS NULL
     ORDER BY v.created_at DESC, v.id DESC`, ownerId, noteId,
  );
  return rows.map(metadata);
}

export async function getNoteVersion(db: SQLiteDatabase, ownerId: string, noteId: string, versionId: string): Promise<NoteVersionDocument> {
  const row = await db.getFirstAsync<VersionRow>(
    `SELECT v.* FROM subject_note_versions v JOIN subject_notes n ON n.id=v.note_id AND n.owner_id=v.owner_id
     JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE v.id=? AND v.owner_id=? AND v.note_id=? AND v.deleted_at IS NULL AND n.deleted_at IS NULL AND s.deleted_at IS NULL`,
    versionId, ownerId, noteId,
  );
  if (!row) throw new Error('Esta versão não está disponível nesta conta.');
  return { ...metadata(row), document: row.document_json
    ? readNoteDocument(row.document_json) : textNoteDocument(row.content, randomUUID) };
}

export async function checkpointSubjectNote(db: SQLiteDatabase, ownerId: string, noteId: string): Promise<boolean> {
  return localTransaction(db, async () => {
    const note = await availableNote(db, ownerId, noteId);
    const previous = await db.getFirstAsync<{ id: string }>('SELECT id FROM subject_note_versions WHERE owner_id=? AND note_id=? AND deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 1', ownerId, noteId);
    const id = await recordNoteVersion(db, ownerId, note, 'manual', true);
    return Boolean(id && id !== previous?.id);
  });
}

async function availableNote(db: SQLiteDatabase, ownerId: string, noteId: string) {
  const note = await db.getFirstAsync<NoteSnapshot & { sync_version: number }>(
    `SELECT n.* FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE n.id=? AND n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL`, noteId, ownerId,
  );
  if (!note) throw new Error('Esta anotação não está disponível nesta conta.');
  return note;
}

export async function restoreNoteVersion(
  db: SQLiteDatabase, ownerId: string, noteId: string, versionId: string, expectedUpdatedAt: string,
): Promise<NoteVersionDocument> {
  return localTransaction(db, async () => {
    const current = await availableNote(db, ownerId, noteId);
    if (current.updated_at !== expectedUpdatedAt) {
      throw new Error('A anotação foi alterada. Feche e abra o histórico novamente antes de restaurar.');
    }
    const version = await getNoteVersion(db, ownerId, noteId, versionId);
    await recordNoteVersion(db, ownerId, current, 'before_restore', true);
    const updatedAt = nextUpdatedAt(current.updated_at);
    // Restore only writing content: identity, hierarchy, favorite and creation date stay intact.
    await db.runAsync(
      'UPDATE subject_notes SET title=?,content=?,document_json=?,updated_at=?,sync_version=? WHERE id=? AND owner_id=?',
      version.title, version.content, JSON.stringify(version.document), updatedAt, current.sync_version + 1, noteId, ownerId,
    );
    await queueSync(db, 'subject_notes', noteId, ownerId, current.sync_version + 1);
    await recordNoteVersion(db, ownerId, { id: noteId, title: version.title, content: version.content,
      document_json: JSON.stringify(version.document), updated_at: updatedAt }, 'restored', true);
    return version;
  });
}
