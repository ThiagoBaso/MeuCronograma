import { userMessage } from '@/features/userMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { saveSubjectNote } from '@/data/subjectNotes';
import { noteDraftKey, writeNoteDraft } from '@/data/noteDrafts';
import type { SubjectNote } from '@/types/domain';
import { noteHasContent, type NoteDocument } from '@/types/noteDocument';

type Draft = { title: string; document: NoteDocument };
const sameDraft = (left: Draft, right: Draft) => left.title === right.title && left.document === right.document;

export function useSubjectNoteAutosave({ db, ownerId, subjectId, parentNoteId, initialNote, initialDocument, syncNow }: {
  db: SQLiteDatabase; ownerId: string; subjectId: string; initialNote: SubjectNote | null;
  initialDocument: NoteDocument;
  parentNoteId?: string;
  syncNow: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>({ title: initialNote?.title ?? '', document: initialDocument });
  const [savedDraft, setSavedDraft] = useState(draft);
  const [noteId, setNoteId] = useState(initialNote?.id);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const latest = useRef(draft);
  const saved = useRef(draft);
  const persistedId = useRef(initialNote?.id);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const recoveryKey = useRef(noteDraftKey(ownerId, subjectId, initialNote?.id, parentNoteId)).current;

  const needsSave = useCallback(() => !sameDraft(latest.current, saved.current)
    && Boolean(persistedId.current || latest.current.title.trim() || noteHasContent(latest.current.document)), []);
  const dirty = !sameDraft(draft, savedDraft) && Boolean(noteId || draft.title.trim() || noteHasContent(draft.document));

  const updateDraft = useCallback((patch: Partial<Draft>) => {
    latest.current = { ...latest.current, ...patch };
    setDraft(latest.current);
    setSaveError(null);
    if (persistedId.current || latest.current.title.trim() || noteHasContent(latest.current.document)) {
      void writeNoteDraft(db, recoveryKey, JSON.stringify(latest.current)).catch(() => {
        if (mounted.current) setSaveError('Não foi possível guardar a cópia de recuperação. Tente salvar novamente.');
      });
    }
  }, [db, recoveryKey]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inFlight.current) return inFlight.current;
    if (!needsSave()) return Promise.resolve(true);

    setSaving(true);
    // One writer drains snapshots in order. Text typed during a write is saved
    // next, using the ID returned by the first insert rather than creating copies.
    inFlight.current = Promise.resolve().then(async () => {
      let wrote = false;
      try {
        while (needsSave()) {
          const snapshot = latest.current;
          const id = await saveSubjectNote(db, ownerId, {
            id: persistedId.current, subjectId,
            title: snapshot.title.trim() || 'Sem título', document: snapshot.document,
            ...(parentNoteId ? { parentNoteId } : {}),
            recovery: { key: recoveryKey, value: JSON.stringify(snapshot) },
          });
          persistedId.current = id;
          saved.current = snapshot;
          wrote = true;
          if (mounted.current) {
            setNoteId(id);
            setSavedDraft(snapshot);
            setSaveError(null);
          }
        }
        return true;
      } catch (failure) {
        if (mounted.current) setSaveError(userMessage(failure, 'Tente novamente.'));
        return false;
      } finally {
        inFlight.current = null;
        if (mounted.current) setSaving(false);
        // The local write is sufficient to leave the editor, even without internet.
        if (wrote) void syncNow().catch(() => undefined);
      }
    });
    return inFlight.current;
  }, [db, ownerId, subjectId, parentNoteId, needsSave, syncNow, recoveryKey]);

  useEffect(() => {
    if (needsSave()) timer.current = setTimeout(() => { void flush(); }, 700);
    return () => clearTimeout(timer.current);
  }, [draft, flush, needsSave]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flush();
    });
    // Browser refresh/close cannot await SQLite. Warn if a local write is pending,
    // and start saving when the tab is hidden, without relying on cloud sync.
    if (Platform.OS !== 'web' || typeof window === 'undefined') return () => subscription.remove();
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (needsSave() || inFlight.current) {
        void flush();
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const visibilityChange = () => { if (document.hidden) void flush(); };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', visibilityChange);
    return () => {
      subscription.remove();
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', visibilityChange);
    };
  }, [flush, needsSave]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(timer.current); };
  }, []);

  const getNoteId = useCallback(() => persistedId.current, []);
  const ensureNoteId = useCallback(async () => {
    if (!persistedId.current && !latest.current.title.trim() && !noteHasContent(latest.current.document)) {
      updateDraft({ title: 'Sem título' });
    }
    return await flush() ? persistedId.current : undefined;
  }, [flush, updateDraft]);
  // A history restore already committed this content. Adopt it without another
  // autosave; the history is opened only after flushing and freezes the editor.
  const acceptSavedDraft = useCallback((snapshot: Draft) => {
    clearTimeout(timer.current);
    latest.current = snapshot;
    saved.current = snapshot;
    setDraft(snapshot);
    setSavedDraft(snapshot);
    setSaveError(null);
  }, []);
  return { draft, updateDraft, noteId, saving, dirty, saveError, flush, getNoteId, ensureNoteId, acceptSavedDraft };
}
