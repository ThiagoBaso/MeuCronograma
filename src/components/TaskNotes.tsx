import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { FormField } from './FormField';
import { IconActionButton } from './IconActionButton';
import { ChoicePopup } from './ChoicePopup';
import { deleteTaskNote, listRoutineNotes, listTaskNotes, saveTaskNote } from '@/data/taskNotes';
import { formatDateDisplay } from '@/data/time';
import { useAuth } from '@/features/auth/AuthProvider';
import type { RoutineTaskNote, TaskNote } from '@/types/domain';

type TaskNotesProps = {
  taskId?: string; rootId?: string; readOnly?: boolean; disabled?: boolean;
  onBusyChange?: (busy: boolean) => void; onDraftChange?: (hasDraft: boolean) => void;
};
type NoteOperation = 'save' | 'remove' | 'refresh';
type RemovalFailure = { id: string; message: string };

export function TaskNotes(props: TaskNotesProps) {
  const { ownerId, isReady } = useAuth();
  return <TaskNotesSession key={JSON.stringify([ownerId, isReady, props.taskId, props.rootId])} {...props} />;
}

function TaskNotesSession({ taskId, rootId, readOnly: readOnlyProp = false, disabled = false, onBusyChange, onDraftChange }: TaskNotesProps) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { ownerId, syncNow, syncStatus } = useAuth();
  const [notes, setNotes] = useState<Array<TaskNote | RoutineTaskNote>>([]);
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [operation, setOperation] = useState<NoteOperation | null>(null);
  const busy = operation !== null;
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [removalError, setRemovalError] = useState<RemovalFailure | null>(null);
  const removalFailure = useRef<RemovalFailure | null>(null);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const readOnly = Boolean(rootId) || readOnlyProp;
  const locked = disabled || busy || loading;
  const active = useRef(true);
  const busyRef = useRef(false);
  const readVersion = useRef(0);
  const refreshQueued = useRef(false);
  const confirmation = useRef<object | null>(null);
  const controls = useRef({ disabled, readOnly, loading, editingId });
  controls.current = { disabled, readOnly, loading, editingId };
  const callbacks = useRef({ onBusyChange, onDraftChange });
  callbacks.current = { onBusyChange, onDraftChange };
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      readVersion.current += 1;
      confirmation.current = null;
      callbacks.current.onBusyChange?.(false);
      callbacks.current.onDraftChange?.(false);
    };
  }, []);

  const load = useCallback(async () => {
    if (!ownerId) return [];
    if (rootId) return listRoutineNotes(db, ownerId, rootId);
    return taskId ? listTaskNotes(db, ownerId, taskId) : [];
  }, [db, ownerId, rootId, taskId]);

  useEffect(() => {
    if (busyRef.current) { refreshQueued.current = true; return; }
    const version = ++readVersion.current;
    const current = () => active.current && version === readVersion.current;
    setLoading(true);
    void load().then((values) => { if (current()) { setNotes(values); setLoadError(null); setRefreshError(null); setLoadFailed(false); } })
      .catch((failure) => { if (current()) { setLoadError(toMessage(failure)); setLoadFailed(true); } })
      .finally(() => { if (current()) setLoading(false); });
    return () => { if (version === readVersion.current) readVersion.current += 1; };
  }, [load, syncStatus, loadAttempt]);

  useEffect(() => {
    if (!loading && !busy && !loadFailed && editingId && !notes.some((note) => note.id === editingId)) {
      setText((draft) => draft.trim() ? `${draft}\n\n${editText}` : editText);
      setEditingId(null);
      setEditText('');
      setComposerExpanded(true);
      setError('Esta anotação foi removida em outro aparelho. Seu texto foi preservado como rascunho de uma nova anotação.');
    }
  }, [notes, loading, busy, loadFailed, editingId, editText]);

  useEffect(() => { onDraftChange?.(Boolean(text.trim() || editingId)); }, [text, editingId, onDraftChange]);
  function setOperationBusy(value: boolean, kind: NoteOperation = 'refresh') {
    busyRef.current = value;
    if (!active.current) return;
    setOperation(value ? kind : null);
    callbacks.current.onBusyChange?.(value);
    if (!value && refreshQueued.current) {
      refreshQueued.current = false;
      setLoadAttempt((attempt) => attempt + 1);
    }
  }
  function beginOperation(kind: NoteOperation = 'refresh') {
    const state = controls.current;
    if (!active.current || busyRef.current || state.disabled || state.loading || (kind !== 'refresh' && state.readOnly)) return false;
    confirmation.current = null;
    readVersion.current += 1;
    setOperationBusy(true, kind);
    return true;
  }
  async function refreshAfterWrite(message: string) {
    if (!active.current) return;
    setOperation('refresh');
    const version = ++readVersion.current;
    const current = () => active.current && version === readVersion.current;
    try {
      const values = await load();
      if (current()) { setNotes(values); setRefreshError(null); setLoadError(null); setLoadFailed(false); }
    }
    catch { if (current()) setRefreshError(message); }
  }
  async function retryRefresh() {
    if (!beginOperation()) return;
    try { await refreshAfterWrite('Não foi possível atualizar a lista. Tente novamente.'); }
    finally { setOperationBusy(false); }
  }

  async function save(id?: string) {
    if (!taskId || !beginOperation('save')) return;
    setError(null);
    setRefreshError(null);
    try {
      await saveTaskNote(db, ownerId, { id, taskId, text: id ? editText : text });
      if (!active.current) return;
      if (id) { setEditingId(null); setEditText(''); }
      else { setText(''); setComposerExpanded(false); }
      void syncNow().catch(() => undefined);
      await refreshAfterWrite('Anotação salva. Não foi possível atualizar a lista.');
    } catch (failure) { if (active.current) setError(userMessage(failure, 'Não foi possível salvar a anotação. Seu texto foi preservado. Tente novamente.')); }
    finally { setOperationBusy(false); }
  }

  async function removeConfirmed(id: string, retry = false) {
    if (retry && removalFailure.current?.id !== id) return;
    if (controls.current.editingId || !beginOperation('remove')) return;
    try {
      await deleteTaskNote(db, ownerId, id);
      if (!active.current) return;
      if (removalFailure.current?.id === id) {
        removalFailure.current = null;
        setRemovalError(null);
      }
      void syncNow().catch(() => undefined);
      await refreshAfterWrite('Anotação removida. Não foi possível atualizar a lista.');
    } catch (failure) {
      if (active.current) {
        const error = { id, message: userMessage(failure, 'Não foi possível remover a anotação. Tente novamente.') };
        removalFailure.current = error;
        setRemovalError(error);
      }
    } finally { setOperationBusy(false); }
  }

  function remove(note: TaskNote) {
    const state = controls.current;
    if (!active.current || busyRef.current || state.disabled || state.readOnly || state.loading || state.editingId || confirmation.current) return;
    const token = {};
    confirmation.current = token;
    const dismiss = () => { if (confirmation.current === token) confirmation.current = null; };
    Alert.alert('Remover anotação?', 'Este texto será removido do andamento da atividade.', [
      { text: 'Voltar', style: 'cancel', onPress: dismiss },
      { text: 'Remover', style: 'destructive', onPress: () => {
        if (confirmation.current !== token) return;
        confirmation.current = null;
        void removeConfirmed(note.id);
      } },
    ], { onDismiss: dismiss });
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.heading}>{rootId ? 'Anotações da rotina' : 'Andamento'}</Text>
        {taskId && !readOnly && !composerExpanded && !editingId && <Pressable accessibilityRole="button" accessibilityLabel="Nova anotação"
          disabled={locked} onPress={() => setComposerExpanded(true)} style={styles.addAction}>
          <FontAwesome name="plus" size={16} color={palette.secondary} />
        </Pressable>}
      </View>
      {!taskId && !rootId ? <Text style={styles.muted}>Salve a atividade para começar a registrar o andamento.</Text> : <>
        {error && !editingId && !composerExpanded && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {removalError && <View>
          <Text accessibilityRole="alert" style={styles.error}>{removalError.message}</Text>
          {!readOnly && <Pressable accessibilityRole="button" accessibilityLabel="Tentar remover anotação novamente"
            accessibilityState={{ disabled: locked || Boolean(editingId), busy: operation === 'remove' }}
            disabled={locked || Boolean(editingId)} onPress={() => void removeConfirmed(removalError.id, true)} style={styles.action}>
            <Text style={styles.link}>Tentar remover novamente</Text>
          </Pressable>}
        </View>}
        {loadError && <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>}
        {loadFailed && <Pressable accessibilityRole="button" disabled={locked} onPress={() => setLoadAttempt((value) => value + 1)} style={styles.action}>
          <Text style={styles.link}>{loading ? 'Carregando anotações…' : 'Tentar carregar anotações novamente'}</Text>
        </Pressable>}
        {refreshError && <View>
          <Text accessibilityRole="alert" style={styles.error}>{refreshError}</Text>
          <Pressable accessibilityRole="button" disabled={locked} onPress={() => void retryRefresh()} style={styles.action}><Text style={styles.link}>Atualizar anotações</Text></Pressable>
        </View>}
        {(loading || operation) && !(operation === 'save' && (editingId || composerExpanded)) && <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {operation === 'save' ? 'Salvando anotação…' : operation === 'remove' ? 'Removendo anotação…' : operation === 'refresh' ? 'Atualizando anotações…' : 'Carregando anotações…'}
        </Text>}
        {!loading && !busy && notes.length === 0 && !error && !loadError && !refreshError && !removalError && <Text style={styles.muted}>Nenhuma anotação por enquanto.</Text>}
        {notes.map((note) => (
          <View key={note.id} style={styles.card}>
            {'taskTitle' in note && <View style={styles.context}>
              <Text style={styles.contextTitle}>{note.taskTitle}</Text>
              <Text style={styles.muted}>{note.dueDate ? formatDateDisplay(note.dueDate) : 'Sem data'}{note.taskCancelled ? ' · Ocorrência cancelada' : ''}</Text>
            </View>}
            <View style={styles.cardHeader}>
              <View style={styles.timestamps}>
                <Text style={styles.date}>{new Date(note.createdAt).toLocaleString('pt-BR')}</Text>
                {note.updatedAt !== note.createdAt && <Text style={styles.date}>Atualizada em {new Date(note.updatedAt).toLocaleString('pt-BR')}</Text>}
              </View>
              {!readOnly && editingId !== note.id && <View style={styles.actions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Editar anotação" disabled={locked || Boolean(editingId)} style={styles.iconAction}
                  onPress={() => { setEditingId(note.id); setEditText(note.text); }}><FontAwesome name="pencil" size={14} color={palette.muted} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Remover anotação" disabled={locked || Boolean(editingId)} style={styles.iconAction}
                  onPress={() => remove(note)}><FontAwesome name="trash-o" size={15} color={palette.muted} /></Pressable>
              </View>}
            </View>
            <Text selectable style={styles.text}>{note.text}</Text>
          </View>
        ))}
      </>}
      {!readOnly && (editingId || composerExpanded) && <ChoicePopup keyboardAvoiding onClose={() => {
        if (busyRef.current) return;
        setEditingId(null); setEditText(''); setComposerExpanded(false);
      }}>
        <FormField label="Andamento" accessibilityLabel={editingId ? 'Texto da anotação' : 'Nova anotação de andamento'}
          value={editingId ? editText : text} onChangeText={editingId ? setEditText : setText} multiline editable={!locked}
          placeholder="O que você fez ou gostaria de registrar?" style={styles.editInput} />
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {operation === 'save' && <Text accessibilityLiveRegion="polite" style={styles.muted}>Salvando anotação…</Text>}
        <View style={styles.popupActions}>
          <IconActionButton label={editingId ? 'Cancelar edição' : 'Cancelar'} icon="times" disabled={locked} onPress={() => {
            setEditingId(null); setEditText(''); setComposerExpanded(false);
          }} />
          <IconActionButton label={editingId ? 'Salvar anotação' : 'Adicionar anotação'} icon="save" busy={operation === 'save'}
            disabled={locked || !(editingId ? editText : text).trim()} onPress={() => void save(editingId ?? undefined)} />
        </View>
      </ChoicePopup>}
    </View>
  );
}

function toMessage(error: unknown): string {
  return userMessage(error, 'Não foi possível atualizar as anotações. Tente novamente.');
}

const createStyles = (palette: Palette) => StyleSheet.create({
  section: { gap: 10, marginTop: 16, marginBottom: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 40 },
  heading: { flex: 1, fontSize: 17, fontWeight: '700', color: palette.text },
  addAction: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6, minHeight: 40 },
  card: { backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, borderRadius: 12, padding: 12, gap: 4 },
  text: { fontSize: 15, lineHeight: 22, color: palette.text },
  date: { fontSize: 12, lineHeight: 17, color: palette.muted },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  timestamps: { flex: 1, gap: 2, paddingTop: 4 },
  editInput: { borderWidth: 0, borderRadius: 8, backgroundColor: palette.raised, fontSize: 15, minHeight: 80 },
  muted: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  context: { gap: 3, marginBottom: 4 },
  contextTitle: { color: palette.accent, fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row' },
  iconAction: { width: 40, height: 32, alignItems: 'center', justifyContent: 'center' },
  popupActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  action: { paddingVertical: 9, paddingHorizontal: 4, minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: palette.link, fontSize: 13, fontWeight: '600' },
  error: { color: palette.danger, fontSize: 13, lineHeight: 19 },
});
