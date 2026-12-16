import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { SubjectNote } from '@/types/domain';
import { noteDocumentText, readNoteDocument, type NoteDocument } from '@/types/noteDocument';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { nextUpdatedAt } from './time';

interface SubjectNoteRow {
  id: string; owner_id: string; subject_id: string; title: string; content: string;
  created_at: string; updated_at: string; deleted_at: string | null; sync_version: number;
  document_json?: string | null;
}

function fromRow(row: SubjectNoteRow): SubjectNote {
  return { id: row.id, subjectId: row.subject_id, title: row.title, content: row.content,
    createdAt: row.created_at, updatedAt: row.updated_at };
}

export async function listSubjectNotes(db: SQLiteDatabase, ownerId: string, subjectId: string): Promise<SubjectNote[]> {
  const rows = await db.getAllAsync<SubjectNoteRow>(
    `SELECT subject_notes.id, subject_notes.subject_id, subject_notes.title,
       subject_notes.content, subject_notes.created_at, subject_notes.updated_at
     FROM subject_notes JOIN subjects
       ON subjects.id=subject_notes.subject_id AND subjects.owner_id=subject_notes.owner_id
     WHERE subject_notes.owner_id=? AND subject_notes.subject_id=?
       AND subject_notes.deleted_at IS NULL AND subjects.deleted_at IS NULL
     ORDER BY subject_notes.updated_at DESC, subject_notes.id`, ownerId, subjectId,
  );
  return rows.map(fromRow);
}

export async function getSubjectNote(db: SQLiteDatabase, ownerId: string, id: string): Promise<SubjectNote | null> {
  const row = await db.getFirstAsync<SubjectNoteRow>(
    `SELECT subject_notes.* FROM subject_notes JOIN subjects
       ON subjects.id=subject_notes.subject_id AND subjects.owner_id=subject_notes.owner_id
     WHERE subject_notes.id=? AND subject_notes.owner_id=?
       AND subject_notes.deleted_at IS NULL AND subjects.deleted_at IS NULL`, id, ownerId,
  );
  if (!row) return null;
  const note = fromRow(row);
  if (row.document_json !== null && row.document_json !== undefined) {
    note.document = readNoteDocument(row.document_json);
  }
  return note;
}

export async function saveSubjectNote(
  db: SQLiteDatabase, ownerId: string, input: { id?: string; subjectId: string; title: string }
    & ({ content: string; document?: never } | { document: NoteDocument; content?: never }),
): Promise<string> {
  const documentJson = input.document && JSON.stringify(input.document);
  const content = documentJson ? noteDocumentText(readNoteDocument(documentJson)) : input.content ?? '';
  return localTransaction(db, async () => {
    const title = input.title.trim();
    if (!title) throw new Error('Informe o título da anotação.');
    const subject = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.subjectId, ownerId,
    );
    if (!subject) throw new Error('Esta disciplina não está disponível.');
    const old = input.id ? await db.getFirstAsync<SubjectNoteRow>(
      'SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.id, ownerId,
    ) : null;
    if (input.id && (!old || old.subject_id !== input.subjectId)) {
      throw new Error('Esta anotação não está mais disponível nesta disciplina.');
    }
    if (!documentJson && old?.document_json && old.content !== content) {
      throw new Error('Abra a anotação no editor de blocos para alterar seu conteúdo.');
    }
    const id = old?.id ?? randomUUID();
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = (old?.sync_version ?? 0) + 1;
    await db.runAsync(
      `INSERT INTO subject_notes (id, owner_id, subject_id, title, content, document_json, created_at, updated_at, sync_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET title=excluded.title, content=excluded.content,
         document_json=excluded.document_json, updated_at=excluded.updated_at, sync_version=excluded.sync_version
       WHERE subject_notes.owner_id=excluded.owner_id AND subject_notes.subject_id=excluded.subject_id`,
      id, ownerId, input.subjectId, title, content, documentJson ?? old?.document_json ?? null,
      old?.created_at ?? updatedAt, updatedAt, version,
    );
    await queueSync(db, 'subject_notes', id, ownerId, version);
    return id;
  });
}

export async function deleteSubjectNote(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const old = await db.getFirstAsync<SubjectNoteRow>(
      'SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!old) return;
    const updatedAt = nextUpdatedAt(old.updated_at);
    await db.runAsync('UPDATE subject_notes SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      updatedAt, updatedAt, old.sync_version + 1, id, ownerId);
    await queueSync(db, 'subject_notes', id, ownerId, old.sync_version + 1);
  });
}
