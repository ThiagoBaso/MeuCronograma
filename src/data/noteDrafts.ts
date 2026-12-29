import type { SQLiteDatabase } from 'expo-sqlite';
import { localTransaction } from './localTransaction';
import { readNoteDocument, type NoteDocument } from '@/types/noteDocument';

export function noteDraftKey(ownerId: string, subjectId: string, noteId?: string, parentId?: string) {
  return `note-draft:${JSON.stringify([ownerId, subjectId, noteId ?? null, noteId ? null : parentId ?? null])}`;
}
export function writeNoteDraft(db: SQLiteDatabase, key: string, value: string) {
  return localTransaction(db, async () => {
    await db.runAsync('INSERT INTO app_meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value);
  }, false);
}
export async function readNoteDraft(db: SQLiteDatabase, key: string): Promise<{ key: string; value: string; title: string; document: NoteDocument } | null> {
  const [owner, subject] = JSON.parse(key.slice('note-draft:'.length)) as string[];
  const prefix = `note-draft:[${JSON.stringify(owner)},${JSON.stringify(subject)},`;
  const row = await db.getFirstAsync<{ key: string; value: string }>(
    'SELECT key,value FROM app_meta WHERE substr(key,1,?)=? ORDER BY CASE WHEN key=? THEN 0 ELSE 1 END,key LIMIT 1', prefix.length, prefix, key);
  if (!row) return null;
  const parsed: unknown = JSON.parse(row.value);
  if (!parsed || typeof parsed !== 'object' || !('title' in parsed) || typeof parsed.title !== 'string'
    || !('document' in parsed)) throw new Error('Não foi possível recuperar o rascunho.');
  return { key: row.key, value: row.value, title: parsed.title, document: readNoteDocument(JSON.stringify(parsed.document)) };
}
