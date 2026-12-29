import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import type { SubjectNote } from '@/types/domain';
import { linkedNoteIds, noteAttachmentIds, noteDocumentText, noteLink, readNoteDocument, textNoteDocument, type NoteDocument } from '@/types/noteDocument';
import { queueSync } from './database';
import { localTransaction } from './localTransaction';
import { nextUpdatedAt } from './time';
import { recordNoteVersion } from './noteVersions';

interface SubjectNoteRow {
  id: string; owner_id: string; subject_id: string; title: string; content: string;
  created_at: string; updated_at: string; deleted_at: string | null; sync_version: number;
  document_json?: string | null;
  parent_note_id?: string | null;
  favorited_at?: string | null;
}

/** Append a reference under the same serialized transaction used by autosave. */
export async function appendIncomingNoteReference(db: SQLiteDatabase, ownerId: string, sourceId: string, destinationId: string): Promise<boolean> {
  return localTransaction(db, async () => {
    if (sourceId === destinationId) throw new Error('Escolha outra anotação.');
    const source = await db.getFirstAsync<SubjectNoteRow>('SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', sourceId, ownerId);
    const destination = await db.getFirstAsync<SubjectNoteRow>('SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', destinationId, ownerId);
    if (!source || !destination) throw new Error('Uma das anotações não está disponível nesta conta.');
    const document = destination.document_json ? readNoteDocument(destination.document_json) : textNoteDocument(destination.content, randomUUID);
    if (linkedNoteIds(document).has(sourceId)) return false;
    document.blocks.push({ id: randomUUID(), type: 'paragraph', props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
      content: [{ type: 'link', href: noteLink(sourceId), content: [{ type: 'text', text: source.title, styles: {} }] }], children: [] });
    const updatedAt = nextUpdatedAt(destination.updated_at); const version = destination.sync_version + 1;
    await recordNoteVersion(db, ownerId, destination, 'automatic', true);
    await db.runAsync('UPDATE subject_notes SET content=?,document_json=?,updated_at=?,sync_version=? WHERE id=? AND owner_id=? AND deleted_at IS NULL',
      noteDocumentText(document), JSON.stringify(document), updatedAt, version, destinationId, ownerId);
    await queueSync(db, 'subject_notes', destinationId, ownerId, version);
    return true;
  });
}

function fromRow(row: SubjectNoteRow): SubjectNote {
  return { id: row.id, subjectId: row.subject_id, title: row.title, content: row.content,
    parentNoteId: row.parent_note_id ?? null, favoritedAt: row.favorited_at ?? null,
    createdAt: row.created_at, updatedAt: row.updated_at };
}

export async function listSubjectNotes(db: SQLiteDatabase, ownerId: string, subjectId: string): Promise<SubjectNote[]> {
  const rows = await db.getAllAsync<SubjectNoteRow>(
    `SELECT subject_notes.id, subject_notes.subject_id, subject_notes.title,
       subject_notes.content, subject_notes.created_at, subject_notes.updated_at, subject_notes.parent_note_id, subject_notes.favorited_at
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
  db: SQLiteDatabase, ownerId: string, input: { id?: string; subjectId: string; title: string; parentNoteId?: string | null; recovery?: { key: string; value: string; copy?: boolean } }
    & ({ content: string; document?: never } | { document: NoteDocument; content?: never }),
): Promise<string> {
  let documentJson = input.document && JSON.stringify(input.document);
  let content = documentJson ? noteDocumentText(readNoteDocument(documentJson)) : input.content ?? '';
  return localTransaction(db, async () => {
    const title = input.title.trim();
    if (!title) throw new Error('Informe o título da anotação.');
    const subject = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.subjectId, ownerId,
    );
    if (!subject) throw new Error('Esta disciplina não está disponível.');
    if (input.recovery && !input.recovery.key.startsWith(`note-draft:[${JSON.stringify(ownerId)},${JSON.stringify(input.subjectId)},`)) throw new Error('O rascunho não pertence a esta conta.');
    if (input.recovery && !await db.getFirstAsync('SELECT key FROM app_meta WHERE key=? AND value=?', input.recovery.key, input.recovery.value)) {
      // A normal autosave may have no journal if its asynchronous write failed.
      if (input.recovery.copy) throw new Error('Este rascunho já foi recuperado. Abra novamente a anotação.');
    }
    if (input.recovery?.copy && documentJson) {
      const document = readNoteDocument(documentJson);
      const visit = async (blocks: typeof document.blocks): Promise<typeof document.blocks> => Promise.all(blocks.map(async block => {
        const children = await visit(block.children);
        if (block.type !== 'imageAttachment' && block.type !== 'fileAttachment') return { ...block, children };
        const source = await db.getFirstAsync<{ note_id: string }>(
          'SELECT a.note_id FROM local_note_attachments a JOIN subject_notes n ON n.id=a.note_id AND n.owner_id=a.owner_id WHERE a.id=? AND a.owner_id=? AND n.subject_id=? AND n.deleted_at IS NULL', block.props.attachmentId, ownerId, input.subjectId);
        const text = `[${block.type === 'imageAttachment' ? 'Imagem' : 'Arquivo'}: ${block.props.name}]`;
        return { id: block.id, type: 'paragraph', props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' }, children,
          content: source ? [{ type: 'link', href: noteLink(source.note_id), content: [{ type: 'text', text, styles: {} }] }] : [{ type: 'text', text, styles: {} }] };
      }));
      document.blocks = await visit(document.blocks);
      documentJson = JSON.stringify(document); content = noteDocumentText(document);
    }
    const old = input.id ? await db.getFirstAsync<SubjectNoteRow>(
      'SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', input.id, ownerId,
    ) : null;
    if (input.id && (!old || old.subject_id !== input.subjectId)) {
      throw new Error('Esta anotação não está mais disponível nesta disciplina.');
    }
    const parentId = old?.parent_note_id ?? input.parentNoteId ?? null;
    if (old && input.parentNoteId !== undefined && input.parentNoteId !== (old.parent_note_id ?? null)) {
      throw new Error('O vínculo da subpágina não pode ser alterado durante a edição.');
    }
    if (!old && parentId) {
      const parent = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM subject_notes WHERE id=? AND owner_id=? AND subject_id=? AND deleted_at IS NULL',
        parentId, ownerId, input.subjectId,
      );
      if (!parent) throw new Error('A página principal não está disponível nesta disciplina.');
    }
    if (!documentJson && old?.document_json && old.content !== content) {
      throw new Error('Abra a anotação no editor de blocos para alterar seu conteúdo.');
    }
    const id = old?.id ?? randomUUID();
    const updatedAt = nextUpdatedAt(old?.updated_at);
    const version = (old?.sync_version ?? 0) + 1;
    if (old) {
      const previousIds = old.document_json ? noteAttachmentIds(readNoteDocument(old.document_json)) : new Set<string>();
      const nextIds = input.document ? noteAttachmentIds(input.document) : previousIds;
      const removesAttachment = [...previousIds].some((attachmentId) => !nextIds.has(attachmentId));
      await recordNoteVersion(db, ownerId, old, 'automatic', removesAttachment);
    }
    await db.runAsync(
      `INSERT INTO subject_notes (id, owner_id, subject_id, title, content, document_json, created_at, updated_at, sync_version, parent_note_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET title=excluded.title, content=excluded.content,
         document_json=excluded.document_json, updated_at=excluded.updated_at, sync_version=excluded.sync_version
       WHERE subject_notes.owner_id=excluded.owner_id AND subject_notes.subject_id=excluded.subject_id`,
      id, ownerId, input.subjectId, title, content, documentJson ?? old?.document_json ?? null,
      old?.created_at ?? updatedAt, updatedAt, version, parentId,
    );
    await queueSync(db, 'subject_notes', id, ownerId, version);
    if (!old) await recordNoteVersion(db, ownerId, { id, title, content,
      document_json: documentJson ?? null, updated_at: updatedAt }, 'automatic');
    if (input.recovery) await db.runAsync('DELETE FROM app_meta WHERE key=? AND value=?', input.recovery.key, input.recovery.value);
    return id;
  });
}

export type NoteLinkTarget = { id: string; title: string; subjectName: string };

export type NotebookNote = SubjectNote & { subjectName: string; subjectArchivedAt: string | null };

export async function listNotebookNotes(db: SQLiteDatabase, ownerId: string): Promise<NotebookNote[]> {
  const rows = await db.getAllAsync<SubjectNoteRow & { subject_name: string; subject_archived_at: string | null }>(
    `SELECT n.id, n.subject_id, n.title, n.content, n.parent_note_id, n.favorited_at, n.created_at, n.updated_at,
       s.name AS subject_name, s.archived_at AS subject_archived_at
     FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL
     ORDER BY n.updated_at DESC, n.id`, ownerId,
  );
  return rows.map((row) => ({ ...fromRow(row), subjectName: row.subject_name, subjectArchivedAt: row.subject_archived_at }));
}

export function filterNotebookNotes(notes: NotebookNote[], query: string, favoritesOnly = false): NotebookNote[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return notes.filter((note) => {
    const text = normalize(`${note.title}\n${note.content}\n${note.subjectName}`);
    return (!favoritesOnly || Boolean(note.favoritedAt)) && terms.every((term) => text.includes(term));
  });
}

export async function setSubjectNoteFavorite(
  db: SQLiteDatabase, ownerId: string, id: string, favorite: boolean,
): Promise<void> {
  await localTransaction(db, async () => {
    const old = await db.getFirstAsync<SubjectNoteRow>(
      `SELECT n.* FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
       WHERE n.id=? AND n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL`, id, ownerId,
    );
    if (!old) throw new Error('Esta anotação não está disponível nesta conta.');
    if (Boolean(old.favorited_at) === favorite) return;
    const updatedAt = nextUpdatedAt(old.updated_at);
    await db.runAsync('UPDATE subject_notes SET favorited_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      favorite ? updatedAt : null, updatedAt, old.sync_version + 1, id, ownerId);
    await queueSync(db, 'subject_notes', id, ownerId, old.sync_version + 1);
  });
}

export async function listNoteBacklinks(db: SQLiteDatabase, ownerId: string, noteId: string): Promise<NoteLinkTarget[]> {
  const target = await db.getFirstAsync<{ id: string }>(
    `SELECT n.id FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE n.id=? AND n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL`, noteId, ownerId,
  );
  if (!target) return [];
  const rows = await db.getAllAsync<NoteLinkTarget & { document_json: string }>(
    `SELECT n.id, n.title, s.name AS subjectName, n.document_json FROM subject_notes n
     JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE n.owner_id=? AND n.id<>? AND n.deleted_at IS NULL AND s.deleted_at IS NULL AND n.document_json IS NOT NULL
     ORDER BY n.updated_at DESC, n.id`, ownerId, noteId,
  );
  return rows.filter((row) => {
    try { return linkedNoteIds(readNoteDocument(row.document_json)).has(noteId); }
    catch { return false; } // A page with an unsupported document must not hide other references.
  }).map(({ id, title, subjectName }) => ({ id, title, subjectName }));
}

export async function listNoteLinkTargets(db: SQLiteDatabase, ownerId: string): Promise<NoteLinkTarget[]> {
  return db.getAllAsync<NoteLinkTarget>(
    `SELECT n.id, n.title, s.name AS subjectName FROM subject_notes n
      JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
      WHERE n.owner_id=? AND n.deleted_at IS NULL AND s.deleted_at IS NULL
      ORDER BY n.updated_at DESC, n.id`, ownerId,
  );
}

// Missing/deleted ancestors become roots, so their children remain accessible.
// The visited set also keeps malformed remote hierarchies from hiding pages.
export function noteAncestors(notes: SubjectNote[], note: SubjectNote): SubjectNote[] {
  const byId = new Map(notes.map((item) => [item.id, item]));
  const visited = new Set([note.id]);
  const result: SubjectNote[] = [];
  let parentId = note.parentNoteId;
  while (parentId) {
    const parent = byId.get(parentId);
    if (!parent || parent.subjectId !== note.subjectId) break;
    if (visited.has(parentId)) return [];
    visited.add(parentId);
    result.unshift(parent);
    parentId = parent.parentNoteId;
  }
  return result;
}

export function noteChildren(notes: SubjectNote[], parentId: string | null): SubjectNote[] {
  return notes.filter((note) => {
    const ancestors = noteAncestors(notes, note);
    return (ancestors.at(-1)?.id ?? null) === parentId;
  });
}

export async function deleteSubjectNote(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const old = await db.getFirstAsync<SubjectNoteRow>(
      'SELECT * FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId,
    );
    if (!old) return;
    await recordNoteVersion(db, ownerId, old, 'before_delete', true);
    const updatedAt = nextUpdatedAt(old.updated_at);
    await db.runAsync('UPDATE subject_notes SET deleted_at=?, updated_at=?, sync_version=? WHERE id=? AND owner_id=?',
      updatedAt, updatedAt, old.sync_version + 1, id, ownerId);
    await queueSync(db, 'subject_notes', id, ownerId, old.sync_version + 1);
  });
}

export type TrashedNote = NotebookNote & { deletedAt: string };

export async function listTrashedNotes(db: SQLiteDatabase, ownerId: string): Promise<TrashedNote[]> {
  const rows = await db.getAllAsync<SubjectNoteRow & { subject_name: string; subject_archived_at: string | null }>(
    `SELECT n.*,s.name AS subject_name,s.archived_at AS subject_archived_at
     FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
     WHERE n.owner_id=? AND n.deleted_at IS NOT NULL AND s.deleted_at IS NULL
     ORDER BY n.deleted_at DESC,n.id`, ownerId,
  );
  return rows.map((row) => ({ ...fromRow(row), deletedAt: row.deleted_at!,
    subjectName: row.subject_name, subjectArchivedAt: row.subject_archived_at }));
}

export async function restoreTrashedNote(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const old = await db.getFirstAsync<SubjectNoteRow>(
      `SELECT n.* FROM subject_notes n JOIN subjects s ON s.id=n.subject_id AND s.owner_id=n.owner_id
       WHERE n.id=? AND n.owner_id=? AND s.deleted_at IS NULL`, id, ownerId,
    );
    if (!old) throw new Error('Esta anotação não está disponível nesta conta.');
    if (!old.deleted_at) return;
    await db.runAsync('UPDATE subject_notes SET deleted_at=NULL,updated_at=?,sync_version=? WHERE id=? AND owner_id=?',
      nextUpdatedAt(old.updated_at), old.sync_version + 1, id, ownerId);
    await queueSync(db, 'subject_notes', id, ownerId, old.sync_version + 1);
  });
}
