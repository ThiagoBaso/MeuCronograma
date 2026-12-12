import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { FormField } from './FormField';
import { PrimaryButton } from './PrimaryButton';
import { deleteTaskNote, listRoutineNotes, listTaskNotes, saveTaskNote } from '@/data/taskNotes';
import { formatDateDisplay } from '@/data/time';
import { useAuth } from '@/features/auth/AuthProvider';
import type { RoutineTaskNote, TaskNote } from '@/types/domain';

export function TaskNotes({ taskId, rootId, readOnly: readOnlyProp = false, disabled = false, onBusyChange, onDraftChange }: {
  taskId?: string; rootId?: string; readOnly?: boolean; disabled?: boolean;
  onBusyChange?: (busy: boolean) => void; onDraftChange?: (hasDraft: boolean) => void;
}) {
  const db = useSQLiteContext();
  const { ownerId, syncNow, syncStatus } = useAuth();
  const [notes, setNotes] = useState<Array<TaskNote | RoutineTaskNote>>([]);
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readOnly = Boolean(rootId) || readOnlyProp;
  const locked = disabled || busy || loading;

  const load = useCallback(async () => {
    if (!ownerId) return [];
    if (rootId) return listRoutineNotes(db, ownerId, rootId);
    return taskId ? listTaskNotes(db, ownerId, taskId) : [];
  }, [db, ownerId, rootId, taskId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void load().then((values) => { if (active) { setNotes(values); setError(null); } })
      .catch((failure) => { if (active) setError(toMessage(failure)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load, syncStatus]);

  useEffect(() => {
    if (!loading && editingId && !notes.some((note) => note.id === editingId)) {
      setText((draft) => draft.trim() ? `${draft}\n\n${editText}` : editText);
      setEditingId(null);
      setEditText('');
      setError('Esta anotação foi removida em outro aparelho. Seu texto foi preservado como rascunho de uma nova anotação.');
    }
  }, [notes, loading, editingId, editText]);

  useEffect(() => { onDraftChange?.(Boolean(text.trim() || editingId)); }, [text, editingId, onDraftChange]);
  useEffect(() => () => { onBusyChange?.(false); onDraftChange?.(false); }, [onBusyChange, onDraftChange]);

  function setOperationBusy(value: boolean) {
    setBusy(value);
    onBusyChange?.(value);
  }

  async function save(id?: string) {
    if (!taskId || locked) return;
    setOperationBusy(true);
    setError(null);
    try {
      await saveTaskNote(db, ownerId, { id, taskId, text: id ? editText : text });
      if (id) { setEditingId(null); setEditText(''); } else setText('');
      setNotes(await load());
      void syncNow();
    } catch (failure) { setError(toMessage(failure)); }
    finally { setOperationBusy(false); }
  }

  function remove(note: TaskNote) {
    Alert.alert('Remover anotação?', 'Este texto será removido do andamento da atividade.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => {
        setOperationBusy(true);
        void deleteTaskNote(db, ownerId, note.id).then(async () => {
          setNotes(await load());
          setError(null);
          void syncNow();
        }).catch((failure) => setError(toMessage(failure)))
          .finally(() => setOperationBusy(false));
      } },
    ]);
  }

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{rootId ? 'Anotações da rotina' : 'Andamento'}</Text>
      {!taskId && !rootId ? <Text style={styles.muted}>Salve a atividade para começar a registrar o andamento.</Text> : <>
        {!readOnly && !editingId && <View style={styles.composer}>
          <FormField label="Nova anotação" accessibilityLabel="Nova anotação de andamento" value={text}
            onChangeText={setText} multiline editable={!locked} placeholder="O que você fez ou gostaria de registrar?" />
          <PrimaryButton label="Adicionar anotação" onPress={() => void save()} disabled={locked || !text.trim()} loading={busy} />
          {text.trim() ? <Pressable accessibilityRole="button" disabled={locked} style={styles.action} onPress={() => setText('')}>
            <Text style={styles.link}>Descartar rascunho</Text>
          </Pressable> : null}
        </View>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {loading && <Text style={styles.muted}>Carregando anotações…</Text>}
        {!loading && notes.length === 0 && !error && <Text style={styles.muted}>Nenhuma anotação por enquanto.</Text>}
        {notes.map((note) => (
          <View key={note.id} style={styles.card}>
            {'taskTitle' in note && <View style={styles.context}>
              <Text style={styles.contextTitle}>{note.taskTitle}</Text>
              <Text style={styles.muted}>{note.dueDate ? formatDateDisplay(note.dueDate) : 'Sem data'}{note.taskCancelled ? ' · Ocorrência cancelada' : ''}</Text>
            </View>}
            <Text style={styles.date}>{new Date(note.createdAt).toLocaleString('pt-BR')}</Text>
            {note.updatedAt !== note.createdAt && <Text style={styles.date}>Atualizada em {new Date(note.updatedAt).toLocaleString('pt-BR')}</Text>}
            {editingId === note.id ? <>
              <FormField label="Editar anotação" accessibilityLabel="Texto da anotação" value={editText}
                onChangeText={setEditText} multiline editable={!locked} />
              <PrimaryButton label="Salvar anotação" onPress={() => void save(note.id)} disabled={locked || !editText.trim()} loading={busy} />
              <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => { setEditingId(null); setEditText(''); }}>
                <Text style={styles.link}>Cancelar edição</Text>
              </Pressable>
            </> : <>
              <Text selectable style={styles.text}>{note.text}</Text>
              {!readOnly && <View style={styles.actions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Editar anotação" disabled={locked || Boolean(editingId)} style={styles.action}
                  onPress={() => { setEditingId(note.id); setEditText(note.text); }}><Text style={styles.link}>Editar</Text></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Remover anotação" disabled={locked || Boolean(editingId)} style={styles.action}
                  onPress={() => remove(note)}><Text style={styles.error}>Remover</Text></Pressable>
              </View>}
            </>}
          </View>
        ))}
      </>}
    </View>
  );
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Não foi possível atualizar as anotações. Tente novamente.';
}

const styles = StyleSheet.create({
  section: { gap: 12, marginTop: 22, marginBottom: 12 },
  heading: { fontSize: 18, fontWeight: '700', color: '#191C1E' },
  composer: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E0E3E6', backgroundColor: '#fff' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E0E3E6', borderRadius: 12, padding: 14, gap: 8 },
  text: { fontSize: 15, lineHeight: 22, color: '#191C1E' },
  date: { fontSize: 12, lineHeight: 17, color: '#69717D' },
  muted: { color: '#69717D', fontSize: 13, lineHeight: 19 },
  context: { gap: 3, marginBottom: 4 },
  contextTitle: { color: '#1A4B8C', fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 16 },
  action: { paddingVertical: 9, paddingHorizontal: 4, minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { color: '#005DB7', fontSize: 13, fontWeight: '600' },
  error: { color: '#BA1A1A', fontSize: 13, lineHeight: 19 },
});
