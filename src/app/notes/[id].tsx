import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useFocusEffect, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type AlertButton } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as Clipboard from 'expo-clipboard';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NoteBodyEditor from '@/components/blocks/NoteBodyEditor';
import { EmptyState } from '@/components/EmptyState';
import { NoteNavigation } from '@/components/NoteNavigation';
import { NoteHistoryModal } from '@/components/NoteHistoryModal';
import { NoteLabels } from '@/components/NoteLabels';
import { NoteSharePopup } from '@/components/NoteSharePopup';
import { createNotePackage, exportNotePdf } from '@/features/noteShareService';
import { shareNoteFile } from '@/features/shareNoteFile';
import { backupIO } from '@/features/backupFiles';
import { listLabels, type NoteLabel } from '@/data/noteLabels';
import { restoreNoteVersion } from '@/data/noteVersions';
import { getSubject } from '@/data/repositories';
import { noteDraftKey, readNoteDraft } from '@/data/noteDrafts';
import { saveSubjectNote } from '@/data/subjectNotes';
import { appendIncomingNoteReference, deleteSubjectNote, getSubjectNote, listSubjectNotes, listNoteLinkTargets, listNoteBacklinks, setSubjectNoteFavorite, type NoteLinkTarget } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useSubjectNoteAutosave } from '@/features/useSubjectNoteAutosave';
import { useNoteAttachments } from '@/features/useNoteAttachments';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';
import { internalNoteId, isNoteLink, textNoteDocument, type NoteDocument } from '@/types/noteDocument';

type LoadedDocument = { key: string; savedKey?: string; note: SubjectNote | null; subject: SubjectWithSchedule };

export default function SubjectNoteScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id: string; subjectId?: string; parentId?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const subjectId = typeof params.subjectId === 'string' ? params.subjectId : '';
  const isNew = id === 'new';
  const parentId = typeof params.parentId === 'string' ? params.parentId : undefined;
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const loadKey = JSON.stringify([ownerId, id, subjectId, parentId]);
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
      const key = noteDraftKey(ownerId, parent.id, current?.id, parentId);
      const recovered = await readNoteDraft(db, key);
      if (!active) return;
      if (recovered) {
        const recoveredId = await saveSubjectNote(db, ownerId, {
          subjectId: parent.id, title: `${recovered.title.trim() || 'Sem título'} (rascunho recuperado)`,
          document: recovered.document,
          recovery: { key: recovered.key, value: recovered.value, copy: true },
        });
        if (active) router.replace({ pathname: '/notes/[id]', params: { id: recoveredId } });
        return;
      }
      if (!active) return;
      const document = { key: loadKey, note: current, subject: parent };
      loadedRef.current = document;
      setLoaded(document);
    })().catch((failure) => {
      if (active) {
        loadedRef.current = null;
        setLoaded(null);
        setError(userMessage(failure, 'Não foi possível carregar a anotação.'));
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, ownerId, isReady, id, subjectId, isNew, loadVersion, loadKey]);

  const onCreated = useCallback((noteId: string) => {
    const current = loadedRef.current;
    if (!current || current.savedKey) return;
    const document = { ...current, savedKey: JSON.stringify([ownerId, noteId, subjectId, parentId]) };
    loadedRef.current = document;
    setLoaded(document);
    router.setParams({ id: noteId });
  }, [ownerId, subjectId, parentId, router]);

  if (error) return <View style={[styles.screen, styles.feedback]}>
    <EmptyState title="Não foi possível abrir a anotação" description={error} />
    <Pressable accessibilityRole="button" onPress={() => setLoadVersion((value) => value + 1)} style={styles.headerAction}>
      <Text style={styles.link}>Tentar novamente</Text>
    </Pressable>
  </View>;
  if (!isReady || loading || !loaded || (loaded.key !== loadKey && loaded.savedKey !== loadKey)) return <View style={styles.screen}>
    <ActivityIndicator accessibilityLabel="Carregando anotação" color={palette.accent} style={styles.loading} />
  </View>;

  return <SubjectNoteEditor key={loaded.key} db={db} ownerId={ownerId} subject={loaded.subject}
    initialNote={loaded.note} parentId={parentId} syncNow={syncNow} onCreated={onCreated} />;
}

function SubjectNoteEditor({ db, ownerId, subject, initialNote, parentId, syncNow, onCreated }: {
  db: SQLiteDatabase; ownerId: string; subject: SubjectWithSchedule; initialNote: SubjectNote | null;
  syncNow: () => Promise<void>;
  onCreated: (noteId: string) => void;
  parentId?: string;
}) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { syncStatus } = useAuth();
  const insets = useSafeAreaInsets();
  const [initialDocument, setInitialDocument] = useState(() => initialNote?.document ?? textNoteDocument(initialNote?.content ?? '', randomUUID));
  const [editorGeneration, setEditorGeneration] = useState(0);
  const editorGenerationRef = useRef(0);
  const [history, setHistory] = useState<{ noteId: string; updatedAt: string } | null>(null);
  const [openingHistory, setOpeningHistory] = useState(false);
  const [headerMenu, setHeaderMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copyRequest, setCopyRequest] = useState(0);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const shareOwner = useRef({ active: true, ownerId });
  shareOwner.current.ownerId = ownerId;
  useEffect(() => { shareOwner.current.active = true; return () => { shareOwner.current.active = false; }; }, [ownerId]);
  const [selectedLabels, setSelectedLabels] = useState<NoteLabel[]>([]);
  const [labelsError, setLabelsError] = useState<string | null>(null);
  const [labelsLoading, setLabelsLoading] = useState(false);
  const { draft, updateDraft, noteId, saving, dirty, saveError, flush, getNoteId, ensureNoteId, acceptSavedDraft } = useSubjectNoteAutosave({
    db, ownerId, subjectId: subject.id, parentNoteId: initialNote ? undefined : parentId, initialNote, initialDocument, syncNow,
  });
  const { importing, onPickAttachment, onResolveAttachment, onOpenAttachment } = useNoteAttachments(db, ownerId, ensureNoteId, syncNow);
  const refreshLabels = useCallback(async (isCurrent: () => boolean) => {
    if (!noteId) { setSelectedLabels([]); setLabelsError(null); return; }
    setLabelsLoading(true);
    try {
      const labels = await listLabels(db, ownerId, noteId);
      if (isCurrent()) { setSelectedLabels(labels.filter((label) => label.selected)); setLabelsError(null); }
    }
    catch { if (isCurrent()) setLabelsError('Não foi possível atualizar as etiquetas desta anotação.'); }
    finally { if (isCurrent()) setLabelsLoading(false); }
  }, [db, ownerId, noteId, syncStatus]);
  const labelsRefresh = useTaskRefresh(refreshLabels, { inline: true, scope: `${ownerId}:${noteId ?? ''}` });
  const updateDocument = useCallback(async (document: NoteDocument) => {
    if (editorGeneration !== editorGenerationRef.current) return;
    updateDraft({ document });
  }, [updateDraft, editorGeneration]);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notes, setNotes] = useState<SubjectNote[]>([]);
  const [linkTargets, setLinkTargets] = useState<NoteLinkTarget[]>([]);
  const [backlinks, setBacklinks] = useState<NoteLinkTarget[]>([]);
  const [favorite, setFavorite] = useState(Boolean(initialNote?.favoritedAt));
  const [favoriting, setFavoriting] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [favoriteRetry, setFavoriteRetry] = useState<boolean | null>(null);
  const [navigationError, setNavigationError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [pageFailure, setPageFailure] = useState<{ id: string; message: string } | null>(null);
  const [openingPage, setOpeningPage] = useState(false);
  const navigationSession = useRef(0);
  const navigationActive = useRef(true);
  useFocusEffect(useCallback(() => {
    navigationActive.current = true;
    setOpeningPage(false); setOpeningHistory(false);
    return () => { navigationActive.current = false; navigationSession.current++; };
  }, []));
  function captureNavigation() {
    const session = navigationSession.current;
    return () => navigationActive.current && shareOwner.current.active && navigationSession.current === session;
  }
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [referenceRetry, setReferenceRetry] = useState<string | null>(null);
  const [referencing, setReferencing] = useState(false);
  const navigationRequest = useRef(0);
  const favoriteVersion = useRef(0);
  useEffect(() => () => { navigationRequest.current++; }, [db, ownerId, subject.id, noteId, syncStatus]);
  const reloadNavigation = useCallback(async (isCurrent: () => boolean = () => true) => {
    const request = ++navigationRequest.current;
    const favoriteAtStart = favoriteVersion.current;
    const canApply = () => request === navigationRequest.current && isCurrent() && shareOwner.current.active;
    try {
      const [pages, targets, references] = await Promise.all([
        listSubjectNotes(db, ownerId, subject.id), listNoteLinkTargets(db, ownerId),
        noteId ? listNoteBacklinks(db, ownerId, noteId) : Promise.resolve([]),
      ]);
      if (!canApply()) return;
      setNotes(pages);
      setLinkTargets(targets.filter((target) => target.id !== noteId));
      setBacklinks(references);
      const current = pages.find((note) => note.id === noteId);
      if (current && favoriteAtStart === favoriteVersion.current) setFavorite(Boolean(current.favoritedAt));
      setNavigationError(null);
    } catch {
      if (canApply()) setNavigationError('Não foi possível carregar as páginas. Tente novamente.');
    }
  }, [db, ownerId, subject.id, noteId, syncStatus]);
  useTaskRefresh(reloadNavigation, { inline: true, scope: `${ownerId}:${noteId ?? ''}` });

  async function openPage(id: string) {
    if (deleting || importing || openingPage) return;
    const isCurrent = captureNavigation();
    if (!isCurrent()) return;
    setOpeningPage(true);
    try {
      if (!await flush() || !isCurrent()) return;
      const target = await getSubjectNote(db, ownerId, id);
      if (!isCurrent()) return;
      if (!target) { setPageFailure({ id, message: 'Esta página foi excluída ou não está disponível nesta conta. Volte ao caderno para escolher outra anotação.' }); return; }
      setPageFailure(null);
      router.push({ pathname: '/notes/[id]', params: { id } });
    } catch {
      if (isCurrent()) setPageFailure({ id, message: 'Não foi possível abrir a página. Seu texto continua nesta tela.' });
    } finally { if (isCurrent()) setOpeningPage(false); }
  }

  async function createChild() {
    if (deleting || importing) return;
    const isCurrent = captureNavigation();
    if (!isCurrent()) return;
    if (!getNoteId() && !draft.title.trim()) updateDraft({ title: 'Sem título' });
    if (!await flush() || !isCurrent()) return;
    const savedId = getNoteId();
    if (savedId) router.push({ pathname: '/notes/[id]', params: { id: 'new', subjectId: subject.id, parentId: savedId } });
  }

  async function toggleFavorite(desired = !favorite) {
    if (deleting || importing || favoriting) return;
    favoriteVersion.current++;
    setFavoriting(true);
    try {
      if (!getNoteId() && !draft.title.trim()) updateDraft({ title: 'Sem título' });
      if (!await flush()) return;
      const savedId = getNoteId();
      if (!savedId) return;
      await setSubjectNoteFavorite(db, ownerId, savedId, desired);
      favoriteVersion.current++;
      setFavorite(desired);
      setFavoriteError(null); setFavoriteRetry(null);
      void syncNow();
    } catch {
      setFavoriteError('Não foi possível atualizar o favorito. Tente novamente.');
      setFavoriteRetry(desired);
    } finally { setFavoriting(false); }
  }

  async function openHistory() {
    if (deleting || importing || favoriting || openingHistory) return;
    const isCurrent = captureNavigation();
    if (!isCurrent()) return;
    setOpeningHistory(true);
    try {
      if (!await flush() || !isCurrent()) return;
      const savedId = getNoteId();
      if (!savedId) return;
      const current = await getSubjectNote(db, ownerId, savedId);
      if (!isCurrent()) return;
      if (!current) throw new Error('Esta anotação não está mais disponível.');
      setHistoryError(null);
      setHistory({ noteId: savedId, updatedAt: current.updatedAt });
    } catch (failure) {
      if (isCurrent()) setHistoryError(userMessage(failure, 'Não foi possível abrir o histórico.'));
    } finally { if (isCurrent()) setOpeningHistory(false); }
  }

  async function shareNote(format: 'pdf' | 'package', includeChildren: boolean) {
    const isCurrent = () => shareOwner.current.active && shareOwner.current.ownerId === ownerId;
    const id = await ensureNoteId();
    if (!id || !await flush()) throw new Error('Não foi possível salvar a anotação. Tente salvar novamente antes de compartilhar.');
    if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
    if (format === 'pdf') return exportNotePdf(db, ownerId, id, includeChildren, backupIO, isCurrent);
    const archive = await createNotePackage(db, ownerId, id, includeChildren);
    try {
      if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
      await shareNoteFile(archive.key, archive.name, isCurrent);
    }
    finally { await archive.dispose().catch(() => undefined); }
  }

  async function restoreVersion(versionId: string) {
    if (!history) return;
    const restored = await restoreNoteVersion(db, ownerId, history.noteId, versionId, history.updatedAt);
    editorGenerationRef.current += 1;
    acceptSavedDraft({ title: restored.title, document: restored.document });
    setInitialDocument(restored.document);
    setEditorGeneration((value) => value + 1);
    setHistory(null);
    setNavigationError(null);
    void reloadNavigation();
    void syncNow().catch(() => undefined);
  }

  async function openLink(href: string) {
    const target = internalNoteId(href);
    if (target) await openPage(target);
    else if (isNoteLink(href)) await Linking.openURL(href);
  }
  const createBacklink = useCallback(async (targetId: string) => {
    if (referencing || deleting || importing) return;
    setReferencing(true);
    try {
      const id = await ensureNoteId();
      if (!id || !await flush()) throw new Error('Não foi possível salvar a anotação atual.');
      await appendIncomingNoteReference(db, ownerId, id, targetId);
      setReferenceError(null);
      setReferenceRetry(null);
      await reloadNavigation();
      void syncNow().catch(() => undefined);
    } catch (failure) {
      setReferenceError(userMessage(failure, 'Não foi possível criar a referência. Tente novamente.'));
      setReferenceRetry(targetId);
    } finally { setReferencing(false); }
  }, [db, ownerId, ensureNoteId, flush, reloadNavigation, syncNow, referencing, deleting, importing]);
  const [allowLeave, setAllowLeave] = useState(false);
  const leaving = useRef(false);
  const disablePrevention = usePreventRemove(!allowLeave && (dirty || saving || deleting || importing), ({ repeat }) => {
    if (deleting || importing || leaving.current) return;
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

  async function moveToTrash() {
    if (!noteId || deleting || importing || openingHistory || history) return;
    const isCurrent = captureNavigation();
    if (!isCurrent()) return;
    setDeleting(true);
    try {
      // Finish autosave so a pending write cannot recreate the deleted page.
      if (!await flush() || !isCurrent()) return;
      await deleteSubjectNote(db, ownerId, noteId);
      if (!isCurrent()) return;
      setDeleteError(null);
      void syncNow().catch(() => undefined);
      finish();
    } catch (failure) { if (shareOwner.current.active) setDeleteError(userMessage(failure, 'Não foi possível mover para a lixeira. Tente novamente.')); }
    finally { if (shareOwner.current.active) setDeleting(false); }
  }

  function remove() {
    if (!noteId || deleting || importing || openingHistory || history) return;
    const buttons: AlertButton[] = [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Mover para a lixeira', style: 'destructive', onPress: () => { void moveToTrash(); } },
    ];
    if (Platform.OS === 'web') {
      if (window.confirm('Mover esta anotação para a lixeira? Suas subpáginas continuarão disponíveis no caderno da disciplina.')) buttons[1].onPress?.();
    } else Alert.alert('Mover anotação para a lixeira?', 'Você poderá restaurá-la depois. Suas subpáginas continuarão disponíveis no caderno da disciplina.', buttons);
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: subject.name,
        header: () => <View style={{ paddingTop: insets.top, backgroundColor: palette.chrome }}><View style={styles.compactHeader}>
          <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => { if (router.canGoBack()) router.back(); else router.replace({ pathname: '/subjects/[id]', params: { id: subject.id } }); }} style={styles.headerAction}><FontAwesome name="arrow-left" size={18} color={palette.onChrome} /></Pressable>
          <Text numberOfLines={1} style={styles.compactTitle}>{subject.name}</Text>
          <View style={styles.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Nova subpágina" onPress={() => void createChild()} style={styles.headerAction}>
            <FontAwesome name="file-text-o" size={18} color={palette.onChrome} />
            <View style={styles.subpageBadge}><FontAwesome name="plus" size={9} color={palette.chrome} /></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Copiar seleção ou anotação" accessibilityHint="Copia o trecho selecionado ou a anotação inteira" onPress={() => { setCopyMessage(null); setCopyRequest((value) => value + 1); }} style={styles.headerAction}>
            <FontAwesome name="copy" size={18} color={palette.onChrome} />
          </Pressable>
          <NoteLabels db={db} ownerId={ownerId} ensureNoteId={ensureNoteId} syncNow={syncNow} onChanged={() => void labelsRefresh.retry()} />
          <Pressable accessibilityRole="button" accessibilityLabel="Mais opções da anotação" onPress={() => setHeaderMenu(true)} style={styles.headerAction}><FontAwesome name="ellipsis-v" size={19} color={palette.onChrome} /></Pressable>
          </View></View></View>,
      }} />
      <Modal transparent visible={headerMenu} animationType="fade" onRequestClose={() => setHeaderMenu(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setHeaderMenu(false)}><View style={styles.menu}>
          {noteId && <Pressable accessibilityRole="button" accessibilityLabel="Abrir histórico de versões"
            disabled={deleting || importing || favoriting || openingHistory || Boolean(history)} onPress={() => { setHeaderMenu(false); void openHistory(); }} style={styles.menuAction}>
            <Text style={styles.menuText}>Histórico de versões</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="Compartilhar anotação" disabled={deleting || importing || favoriting || openingHistory || Boolean(history)}
            onPress={() => { setHeaderMenu(false); setSharing(true); }} style={styles.menuAction}><Text style={styles.menuText}>Compartilhar</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
            accessibilityState={{ selected: favorite }} disabled={deleting || importing || favoriting || openingHistory || Boolean(history)} onPress={() => { setHeaderMenu(false); void toggleFavorite(); }} style={styles.menuAction}>
            <Text style={styles.menuText}>{favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}</Text>
          </Pressable>
          {noteId && <Pressable accessibilityRole="button" accessibilityLabel="Excluir anotação"
            disabled={deleting || importing || favoriting || openingHistory || Boolean(history)} onPress={() => { setHeaderMenu(false); remove(); }} style={styles.menuAction}><Text style={styles.menuText}>Excluir anotação</Text></Pressable>}
        </View></Pressable>
      </Modal>
      {sharing && <NoteSharePopup onClose={() => setSharing(false)} onShare={shareNote} />}
      {copyMessage && <Text accessibilityLiveRegion="polite" accessibilityRole={copyMessage.startsWith('Não') ? 'alert' : undefined} style={styles.copyFeedback}>{copyMessage}</Text>}
      {saveError && <View style={styles.saveFeedback}>
        <Text accessibilityRole="alert" style={styles.saveError}>Não foi possível salvar. {saveError} Seu texto continua nesta tela.</Text>
        <Pressable accessibilityRole="button" disabled={saving || deleting} onPress={() => void flush()}>
          <Text style={styles.link}>Tentar salvar novamente</Text>
        </Pressable>
      </View>}
      <View style={styles.document} accessibilityElementsHidden={Boolean(history)}
        importantForAccessibility={history ? 'no-hide-descendants' : 'auto'}>
        <NoteNavigation notes={notes} noteId={noteId} parentId={parentId} subjectName={subject.name} disabled={deleting || importing}
          onSubject={() => { const isCurrent = captureNavigation(); void flush().then((saved) => {
            if (saved && isCurrent()) router.push({ pathname: '/subjects/[id]', params: { id: subject.id } });
          }); }}
          onOpen={(id) => { void openPage(id); }} onCreate={() => { void createChild(); }} />
        {deleteError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{deleteError}</Text>
          <Pressable accessibilityRole="button" disabled={deleting || importing || openingHistory || Boolean(history)} onPress={() => void moveToTrash()}>
            <Text style={styles.link}>Tentar mover para a lixeira novamente</Text>
          </Pressable>
        </View>}
        {labelsError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{labelsError}</Text>
          <Pressable accessibilityRole="button" disabled={labelsLoading || deleting || importing} onPress={() => void labelsRefresh.retry()}>
            <Text style={styles.link}>Tentar atualizar etiquetas novamente</Text>
          </Pressable>
        </View>}
        {favoriteError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" style={styles.saveError}>{favoriteError}</Text>
          <Pressable accessibilityRole="button" disabled={favoriting || deleting || importing}
            onPress={() => { if (favoriteRetry !== null) void toggleFavorite(favoriteRetry); }}>
            <Text style={styles.link}>{favoriting ? 'Atualizando favorito…' : 'Tentar alterar favorito novamente'}</Text>
          </Pressable>
        </View>}
        {navigationError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{navigationError}</Text>
          <Pressable accessibilityRole="button" onPress={() => void reloadNavigation()}><Text style={styles.link}>Atualizar páginas</Text></Pressable>
        </View>}
        {historyError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{historyError}</Text>
          <Pressable accessibilityRole="button" disabled={openingHistory || deleting || importing || favoriting || Boolean(history)} onPress={() => void openHistory()}>
            <Text style={styles.link}>{openingHistory ? 'Abrindo histórico…' : 'Tentar abrir histórico novamente'}</Text>
          </Pressable>
        </View>}
        {pageFailure && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{pageFailure.message}</Text>
          <Pressable accessibilityRole="button" disabled={openingPage || deleting || importing} onPress={() => void openPage(pageFailure.id)}>
            <Text style={styles.link}>{openingPage ? 'Abrindo página…' : 'Tentar abrir página novamente'}</Text>
          </Pressable>
        </View>}
        {referenceError && <View style={styles.saveFeedback}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.saveError}>{referenceError}</Text>
          <Pressable accessibilityRole="button" disabled={referencing || deleting || importing || !referenceRetry}
            onPress={() => { if (referenceRetry) void createBacklink(referenceRetry); }}>
            <Text style={styles.link}>{referencing ? 'Criando referência…' : 'Tentar criar referência novamente'}</Text>
          </Pressable>
        </View>}
        <View style={styles.body}>
          <NoteBodyEditor key={editorGeneration} palette={palette} initialDocument={initialDocument} editable={!deleting && !importing && !history && !openingHistory} onDocumentChange={updateDocument}
            copyRequest={copyRequest} onCopyContent={async (content, scope) => {
              try {
                if (!content.trim()) throw new Error('empty');
                await Clipboard.setStringAsync(content);
                setCopyMessage(scope === 'selection' ? 'Trecho copiado.' : 'Anotação copiada.');
              } catch { setCopyMessage('Não foi possível copiar. Tente novamente.'); }
            }}
            onOpenLink={openLink} linkTargets={linkTargets} backlinks={backlinks} scrollOnWeb={Platform.OS === 'web'}
            title={draft.title} labels={selectedLabels.map((label) => label.name)} onTitleChange={async (title) => updateDraft({ title })} onCreateBacklink={createBacklink}
            onPickAttachment={onPickAttachment} onResolveAttachment={onResolveAttachment} onOpenAttachment={onOpenAttachment}
            dom={{ style: styles.webView, showsHorizontalScrollIndicator: false }} />
        </View>
      </View>
      {history && <NoteHistoryModal ownerId={ownerId} noteId={history.noteId} onClose={() => setHistory(null)} onRestore={restoreVersion} />}
    </KeyboardAvoidingView>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  loading: { marginTop: 40 },
  feedback: { padding: 20 },
  document: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingTop: 4 },
  title: { color: palette.text, fontSize: 26, fontWeight: '700', padding: 0, minHeight: 48, marginHorizontal: 24, marginBottom: 6 },
  body: { flex: 1, minHeight: 0, overflow: 'hidden' },
  webView: { flex: 1, backgroundColor: palette.background },
  saveFeedback: { gap: 8, paddingHorizontal: 20, paddingTop: 12 },
  copyFeedback: { paddingHorizontal: 20, paddingVertical: 6, color: palette.muted, fontSize: 12 },
  saveError: { color: palette.danger, fontSize: 13, lineHeight: 19 },
  headerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  subpageBadge: { position: 'absolute', right: 7, bottom: 7, width: 14, height: 14, borderRadius: 7, backgroundColor: palette.onChrome, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  compactHeader: { height: 44, flexDirection: 'row', alignItems: 'center' },
  compactTitle: { flex: 1, color: palette.onChrome, fontWeight: '600', fontSize: 16 },
  labelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginHorizontal: 24, marginBottom: 2 },
  labelChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: palette.selected, borderRadius: 5, paddingHorizontal: 7, paddingVertical: 2 },
  labelText: { fontSize: 11, color: palette.muted },
  menuBackdrop: { flex: 1, backgroundColor: '#0004', alignItems: 'flex-end', paddingTop: 52, paddingRight: 12 },
  menu: { backgroundColor: palette.menu, borderRadius: 10, minWidth: 210, padding: 6, elevation: 5 },
  menuAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  menuText: { color: palette.text },
  link: { color: palette.link, fontWeight: '600' },
});
