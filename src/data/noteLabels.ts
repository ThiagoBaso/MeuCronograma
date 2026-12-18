import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { localTransaction } from './localTransaction';
import { queueSync } from './database';
import { nextUpdatedAt } from './time';

export type NoteLabel = { id: string; name: string; selected: boolean };
export type SubjectNoteLabel = { noteId: string; id: string; name: string };
export async function listSubjectNoteLabels(db: SQLiteDatabase, ownerId: string, subjectId: string): Promise<SubjectNoteLabel[]> {
  return db.getAllAsync<SubjectNoteLabel>(`SELECT DISTINCT n.id AS noteId,l.id,l.name FROM subject_notes n
    JOIN note_label_links x ON x.note_id=n.id AND x.owner_id=n.owner_id AND x.deleted_at IS NULL
    JOIN note_labels l ON l.id=x.label_id AND l.owner_id=x.owner_id AND l.deleted_at IS NULL
    WHERE n.owner_id=? AND n.subject_id=? AND n.deleted_at IS NULL ORDER BY l.name COLLATE NOCASE,l.id,n.id`, ownerId, subjectId);
}
type Row = { id: string; name: string; updated_at: string; sync_version: number; deleted_at: string | null };
type Link = { id: string; updated_at: string; sync_version: number; deleted_at: string | null };
function nameFor(input: string) {
  const name = input.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) throw new Error('Use um nome de até 80 caracteres.');
  return name;
}
export async function listLabels(db: SQLiteDatabase, ownerId: string, noteId = ''): Promise<NoteLabel[]> {
  return db.getAllAsync<NoteLabel>(`SELECT l.id,l.name,EXISTS (SELECT 1 FROM note_label_links x
    WHERE x.owner_id=l.owner_id AND x.label_id=l.id AND x.note_id=? AND x.deleted_at IS NULL) AS selected
    FROM note_labels l WHERE l.owner_id=? AND l.deleted_at IS NULL ORDER BY l.name COLLATE NOCASE,l.id`, noteId, ownerId);
}
export async function saveLabel(db: SQLiteDatabase, ownerId: string, input: string, id?: string) {
  const name = nameFor(input);
  return localTransaction(db, async () => {
    const existing = id ? await db.getFirstAsync<Row>('SELECT * FROM note_labels WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId) : null;
    if (id && !existing) throw new Error('Esta etiqueta não está disponível.');
    const all = await listLabels(db, ownerId);
    if (all.some((label) => label.id !== id && label.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) throw new Error('Já existe uma etiqueta com esse nome.');
    const labelId = id ?? randomUUID(); const now = nextUpdatedAt(existing?.updated_at); const version = (existing?.sync_version ?? 0) + 1;
    if (existing) await db.runAsync('UPDATE note_labels SET name=?,updated_at=?,sync_version=? WHERE id=? AND owner_id=?', name, now, version, labelId, ownerId);
    else await db.runAsync('INSERT INTO note_labels(id,owner_id,name,created_at,updated_at,sync_version) VALUES(?,?,?,?,?,?)', labelId, ownerId, name, now, now, version);
    await queueSync(db, 'note_labels', labelId, ownerId, version);
    return labelId;
  });
}
export async function deleteLabel(db: SQLiteDatabase, ownerId: string, id: string) {
  await localTransaction(db, async () => {
    const row = await db.getFirstAsync<Row>('SELECT * FROM note_labels WHERE id=? AND owner_id=? AND deleted_at IS NULL', id, ownerId);
    if (!row) throw new Error('Esta etiqueta não está disponível.');
    const now = nextUpdatedAt(row.updated_at); const version = row.sync_version + 1;
    await db.runAsync('UPDATE note_labels SET deleted_at=?,updated_at=?,sync_version=? WHERE id=? AND owner_id=?', now, now, version, id, ownerId);
    await queueSync(db, 'note_labels', id, ownerId, version);
  });
}
export async function setNoteLabel(db: SQLiteDatabase, ownerId: string, noteId: string, labelId: string, selected: boolean) {
  await localTransaction(db, async () => {
    const note = await db.getFirstAsync('SELECT id FROM subject_notes WHERE id=? AND owner_id=? AND deleted_at IS NULL', noteId, ownerId);
    const label = await db.getFirstAsync('SELECT id FROM note_labels WHERE id=? AND owner_id=? AND deleted_at IS NULL', labelId, ownerId);
    if (!note || !label) throw new Error('A anotação ou etiqueta não está disponível.');
    const rows = await db.getAllAsync<Link>('SELECT * FROM note_label_links WHERE owner_id=? AND note_id=? AND label_id=? ORDER BY id', ownerId, noteId, labelId);
    const active = rows.filter((row) => !row.deleted_at);
    if (selected && active.length) return;
    if (!selected && !active.length) return;
    const updates = selected ? [rows[0] ?? null] : active;
    for (const row of updates) {
      const id = row?.id ?? randomUUID(); const now = nextUpdatedAt(row?.updated_at); const version = (row?.sync_version ?? 0) + 1;
      if (row) await db.runAsync('UPDATE note_label_links SET deleted_at=?,updated_at=?,sync_version=? WHERE id=? AND owner_id=?', selected ? null : now, now, version, id, ownerId);
      else await db.runAsync('INSERT INTO note_label_links(id,owner_id,note_id,label_id,created_at,updated_at,sync_version) VALUES(?,?,?,?,?,?,?)', id, ownerId, noteId, labelId, now, now, version);
      await queueSync(db, 'note_label_links', id, ownerId, version);
    }
  });
}
export async function noteIdsForLabel(db: SQLiteDatabase, ownerId: string, labelId: string): Promise<string[]> {
  const rows = await db.getAllAsync<{note_id:string}>(`SELECT DISTINCT x.note_id FROM note_label_links x JOIN note_labels l ON l.id=x.label_id AND l.owner_id=x.owner_id
    WHERE x.owner_id=? AND x.label_id=? AND x.deleted_at IS NULL AND l.deleted_at IS NULL`, ownerId, labelId);
  return rows.map((row) => row.note_id);
}
