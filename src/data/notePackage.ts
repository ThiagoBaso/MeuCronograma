import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { BACKUP_COLUMNS, type BackupData, type BackupRow } from './backupFormat';
import { BACKUP_TABLES } from './syncTables';
import { localTransaction } from './localTransaction';
import { planBackupRestore } from './backups';
import { noteAttachmentIds, noteDocumentText, noteInlineContents, internalNoteId, readNoteDocument, type NoteBlock } from '@/types/noteDocument';

type AttachmentRow = { id: string; note_id: string; name: string; mime_type: string; byte_size: number; storage_key: string; created_at: string };

export async function captureNotePackage(db: SQLiteDatabase, ownerId: string, noteId: string, includeChildren: boolean) {
  return localTransaction(db, async () => {
    const root = await db.getFirstAsync<BackupRow>(
      `SELECT ${BACKUP_COLUMNS.subject_notes.join(',')} FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL`, noteId, ownerId,
    );
    if (!root) throw new Error('Esta anotação não está disponível nesta conta.');
    const all = includeChildren ? await db.getAllAsync<BackupRow>(
      `SELECT ${BACKUP_COLUMNS.subject_notes.join(',')} FROM subject_notes WHERE subject_id=? AND owner_id=? AND deleted_at IS NULL ORDER BY created_at,id`,
      root.subject_id, ownerId,
    ) : [root];
    const selected: BackupRow[] = [root];
    const ids = new Set([String(root.id)]);
    for (let i = 0; i < selected.length; i++) {
      for (const row of all) if (row.parent_note_id === selected[i].id && !ids.has(String(row.id))) {
        ids.add(String(row.id)); selected.push(row);
        if (selected.length > 1000) throw new Error('O pacote pode conter até 1.000 páginas.');
      }
    }
    const files: AttachmentRow[] = [];
    const fileIds = new Set<string>();
    const placeholderSubject = randomUUID();
    const notes = selected.map((row) => {
      const copy: BackupRow = { ...row, subject_id: placeholderSubject, parent_note_id: row.id === root.id ? null : row.parent_note_id, favorited_at: null };
      if (typeof copy.document_json === 'string') {
        const doc = readNoteDocument(copy.document_json);
        for (const id of noteAttachmentIds(doc)) fileIds.add(id);
        // Links to pages outside this export become readable text, not broken or private references.
        const visit = (blocks: NoteBlock[]) => blocks.forEach((block) => {
          for (const parts of noteInlineContents(block)) {
            for (let i = parts.length - 1; i >= 0; i--) {
              const part = parts[i];
              if (part.type === 'link' && internalNoteId(part.href) && !ids.has(internalNoteId(part.href)!)) parts.splice(i, 1, ...part.content);
            }
          }
          visit(block.children);
        });
        visit(doc.blocks); copy.document_json = JSON.stringify(doc);
      }
      return copy;
    });
    for (const id of fileIds) {
      const file = await db.getFirstAsync<AttachmentRow>(
        'SELECT id,note_id,name,mime_type,byte_size,storage_key,created_at FROM local_note_attachments WHERE id=? AND owner_id=?', id, ownerId,
      );
      if (!file || !ids.has(file.note_id)) throw new Error('Um anexo desta anotação não está disponível neste aparelho.');
      files.push(file);
    }
    const tables = Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupData['tables'];
    const now = new Date().toISOString();
    tables.subjects = [{ id: placeholderSubject, name: 'Anotação compartilhada', teacher: null, color_id: 'blue', updated_at: now, deleted_at: null, kind: 'academic', archived_at: null }];
    tables.subject_notes = notes;
    return { id: randomUUID(), createdAt: now, tables, files };
  });
}

export function validateNotePackage(data: BackupData) {
  if (data.tables.subjects.length !== 1 || !data.tables.subject_notes.length || data.tables.subject_notes.length > 1000 ||
      BACKUP_TABLES.some((table) => table !== 'subjects' && table !== 'subject_notes' && data.tables[table].length)) {
    throw new Error('Este arquivo não contém um pacote de anotação válido.');
  }
  const notes = data.tables.subject_notes;
  const root = notes.filter((note) => note.parent_note_id === null);
  if (root.length !== 1 || notes.some((note) => note.deleted_at !== null || note.favorited_at !== null)) throw new Error('A estrutura das páginas é inválida.');
  const seen = new Set([String(root[0].id)]);
  for (let pass = 0; pass < notes.length; pass++) for (const note of notes) if (note.parent_note_id && seen.has(String(note.parent_note_id))) seen.add(String(note.id));
  if (seen.size !== notes.length) throw new Error('A estrutura das páginas é inválida.');
  const referenced = new Set<string>();
  for (const note of notes) if (typeof note.document_json === 'string') {
    const doc = readNoteDocument(note.document_json);
    for (const id of noteAttachmentIds(doc)) {
      const file = data.attachments.find((asset) => asset.id === id);
      if (!file || file.note_id !== note.id) throw new Error('Um anexo do pacote é inválido.');
      referenced.add(id);
    }
  }
  if (referenced.size !== data.attachments.length) throw new Error('O pacote contém anexos não utilizados.');
}

export async function prepareNoteImport(data: BackupData) {
  validateNotePackage(data);
  return planBackupRestore(data);
}

export async function commitNoteImport(db: SQLiteDatabase, ownerId: string, subjectId: string, plan: Awaited<ReturnType<typeof prepareNoteImport>>, isCurrent: () => boolean = () => true) {
  return localTransaction(db, async () => {
    if (!isCurrent()) throw new Error('A conta mudou durante a importação.');
    const subject = await db.getFirstAsync<{ id: string }>('SELECT id FROM subjects WHERE id=? AND owner_id=? AND deleted_at IS NULL AND archived_at IS NULL', subjectId, ownerId);
    if (!subject) throw new Error('Escolha uma disciplina ativa para receber a anotação.');
    const now = new Date().toISOString();
    const remaining = [...plan.tables.subject_notes];
    const inserted = new Set<string>();
    while (remaining.length) {
      const index = remaining.findIndex((row) => row.parent_note_id === null || inserted.has(String(row.parent_note_id)));
      if (index < 0) throw new Error('A estrutura das páginas é inválida.');
      const [row] = remaining.splice(index, 1);
      const columns = BACKUP_COLUMNS.subject_notes;
      await db.runAsync(`INSERT INTO subject_notes (${columns.join(',')},owner_id,sync_version) VALUES (${columns.map(() => '?').join(',')},?,1)`,
        ...columns.map((column) => {
          if (column === 'subject_id') return subjectId;
          if (column === 'updated_at') return now;
          if (column === 'title') return String(row.title).trim() || 'Sem título';
          if (column === 'content' && typeof row.document_json === 'string') return noteDocumentText(readNoteDocument(row.document_json));
          return row[column];
        }), ownerId);
      await db.runAsync('INSERT INTO sync_queue(entity_type,entity_id,owner_id,version,queued_at) VALUES (?,?,?,1,?)', 'subject_notes', String(row.id), ownerId, now);
      inserted.add(String(row.id));
    }
    for (const file of plan.attachments) await db.runAsync(
      'INSERT INTO local_note_attachments (id,owner_id,note_id,name,mime_type,byte_size,storage_key,created_at) VALUES (?,?,?,?,?,?,?,?)',
      file.id, ownerId, file.note_id, file.name, file.mime_type, file.byte_size, file.storage_key, file.created_at,
    );
    if (!isCurrent()) throw new Error('A conta mudou durante a importação.');
    return String(plan.tables.subject_notes.find((row) => row.parent_note_id === null)!.id);
  });
}
