import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import NoteBodyEditor from '@/components/blocks/NoteBodyEditor';
import { EmptyState } from '@/components/EmptyState';
import { getSubject } from '@/data/repositories';
import { deleteSubjectNote, getSubjectNote } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSubjectNoteAutosave } from '@/features/useSubjectNoteAutosave';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';
import { isNoteLink, textNoteDocument, type NoteDocument } from '@/types/noteDocument';

type LoadedDocument = { key: string; savedKey?: string; note: SubjectNote | null; subject: SubjectWithSchedule };

export default function SubjectNoteScreen() {
  const params = useLocalSearchParams<{ id: string; subjectId?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const subjectId = typeof params.subjectId === 'string' ? params.subjectId : '';
  const isNew = id === 'new';
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const loadKey = JSON.stringify([ownerId, id, subjectId]);
  const [loaded, setLoaded] = useState<LoadedDocument | null>(null);
  const loadedRef = useRef<LoadedDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadVersion, setLoadVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !ownerId) return;
    // The first autosave updates /notes/new to its persisted ID. Keep the same
    // editor and focus; this is the open document, not another page to load.
    if (loadedRef.current?.savedKey === loadKey) return;
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      const current = isNew ? null : await getSubjectNote(db, ownerId, id);
      if (!isNew && !current) throw new Error('Esta anotação não está disponível nesta conta.');
      const parent = await getSubject(db, ownerId, current?.subjectId ?? subjectId);
      if (!parent) throw new Error('A disciplina desta anotação não está disponível.');
      if (!active) return;
      const document = { key: loadKey, note: current, subject: parent };
      loadedRef.current = document;
      setLoaded(document);
    })().catch((failure) => {
      if (active) {
        loadedRef.current = null;
        setLoaded(null);
        setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a anotação.');
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, ownerId, isReady, id, subjectId, isNew, loadVersion, loadKey]);

  const onCreated = useCallback((noteId: string) => {
    const current = loadedRef.current;
    if (!current || current.savedKey) return;
    const document = { ...current, savedKey: JSON.stringify([ownerId, noteId, subjectId]) };
    loadedRef.current = document;
    setLoaded(document);
    router.setParams({ id: noteId });
  }, [ownerId, subjectId, router]);

  if (error) return <View style={[styles.screen, styles.feedback]}>
    <EmptyState title="Não foi possível abrir a anotação" description={error} />
    <Pressable accessibilityRole="button" onPress={() => setLoadVersion((value) => value + 1)} style={styles.headerAction}>
      <Text style={styles.link}>Tentar novamente</Text>
    </Pressable>
  </View>;
  if (!isReady || loading || !loaded || (loaded.key !== loadKey && loaded.savedKey !== loadKey)) return <View style={styles.screen}>
    <ActivityIndicator accessibilityLabel="Carregando anotação" color="#1A4B8C" style={styles.loading} />
  </View>;

  return <SubjectNoteEditor key={loaded.key} db={db} ownerId={ownerId} subject={loaded.subject}
    initialNote={loaded.note} syncNow={syncNow} onCreated={onCreated} />;
}

function SubjectNoteEditor({ db, ownerId, subject, initialNote, syncNow, onCreated }: {
  db: SQLiteDatabase; ownerId: string; subject: SubjectWithSchedule; initialNote: SubjectNote | null;
  syncNow: () => Promise<void>;
  onCreated: (noteId: string) => void;
}) {
  const router = useRouter();
  const [initialDocument] = useState(() => initialNote?.document ?? textNoteDocument(initialNote?.content ?? '', randomUUID));
  const { draft, updateDraft, noteId, saving, dirty, saveError, flush } = useSubjectNoteAutosave({
    db, ownerId, subjectId: subject.id, initialNote, initialDocument, syncNow,
  });
  const updateDocument = useCallback(async (document: NoteDocument) => {
    updateDraft({ document });
  }, [updateDraft]);
  const [deleting, setDeleting] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);
  const leaving = useRef(false);
  const disablePrevention = usePreventRemove(!allowLeave && (dirty || saving || deleting), ({ repeat }) => {
    if (deleting || leaving.current) return;
    leaving.current = true;
    void flush().then((saved) => {
      if (saved) { disablePrevention(); repeat(); }
      else leaving.current = false;
    });
  });

  useEffect(() => {
    if (!initialNote && noteId) onCreated(noteId);
  }, [initialNote, noteId, onCreated]);

  function finish() {
    setAllowLeave(true);
    disablePrevention();
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/subjects/[id]', params: { id: subject.id } });
  }

  function remove() {
    if (!noteId || deleting) return;
    Alert.alert('Excluir anotação?', 'Ela será removida da lista de anotações desta disciplina.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        setDeleting(true);
        // Wait for autosave before deleting so an in-flight write cannot recreate the page.
        void (async () => {
          if (!await flush()) return;
          await deleteSubjectNote(db, ownerId, noteId);
          void syncNow();
          finish();
        })()
          .catch((failure) => Alert.alert('Não foi possível excluir', failure instanceof Error ? failure.message : 'Tente novamente.'))
          .finally(() => setDeleting(false));
      } },
    ]);
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: subject.name,
        headerRight: () => noteId ? <Pressable accessibilityRole="button" accessibilityLabel="Excluir anotação"
          disabled={deleting} onPress={remove} style={styles.headerAction}><FontAwesome name="trash-o" size={20} color="#fff" /></Pressable> : null,
      }} />
      {saveError && <View style={styles.saveFeedback}>
        <Text accessibilityRole="alert" style={styles.saveError}>Não foi possível salvar. {saveError} Seu texto continua nesta tela.</Text>
        <Pressable accessibilityRole="button" disabled={saving || deleting} onPress={() => void flush()}>
          <Text style={styles.link}>Tentar salvar novamente</Text>
        </Pressable>
      </View>}
      <View style={styles.document}>
        <TextInput accessibilityLabel="Título da anotação" placeholder="Título da anotação" placeholderTextColor="#969CA5"
          autoFocus={!initialNote} editable={!deleting} value={draft.title}
          onChangeText={(title) => updateDraft({ title })} style={styles.title} />
        <View style={styles.body}>
          <NoteBodyEditor initialDocument={initialDocument} editable={!deleting} onDocumentChange={updateDocument}
            onOpenLink={openNoteLink} scrollOnWeb={Platform.OS === 'web'}
            dom={{ style: styles.webView, showsHorizontalScrollIndicator: false }} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

async function openNoteLink(href: string) {
  if (isNoteLink(href)) await Linking.openURL(href);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  loading: { marginTop: 40 },
  feedback: { padding: 20 },
  document: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingTop: 16 },
  title: { color: '#191C1E', fontSize: 26, fontWeight: '700', padding: 0, minHeight: 48, marginHorizontal: 24, marginBottom: 6 },
  body: { flex: 1, minHeight: 0, overflow: 'hidden' },
  webView: { flex: 1, backgroundColor: '#fff' },
  saveFeedback: { gap: 8, paddingHorizontal: 20, paddingTop: 12 },
  saveError: { color: '#BA1A1A', fontSize: 13, lineHeight: 19 },
  headerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  link: { color: '#005DB7', fontWeight: '600' },
});
