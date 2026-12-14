import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { getSubject } from '@/data/repositories';
import { deleteSubjectNote, getSubjectNote, saveSubjectNote } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';

export default function SubjectNoteScreen() {
  const params = useLocalSearchParams<{ id: string; subjectId?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const subjectId = typeof params.subjectId === 'string' ? params.subjectId : '';
  const isNew = id === 'new';
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const [note, setNote] = useState<SubjectNote | null>(null);
  const [subject, setSubject] = useState<SubjectWithSchedule | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [original, setOriginal] = useState({ title: '', content: '' });
  const [loading, setLoading] = useState(true);
  const [loadVersion, setLoadVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);
  const dirty = !loading && Boolean(subject) && (title !== original.title || content !== original.content);

  const disablePrevention = usePreventRemove(!allowLeave && (dirty || saving), ({ repeat }) => {
    if (saving) return;
    Alert.alert('Descartar alterações?', 'A anotação tem alterações que ainda não foram salvas.', [
      { text: 'Continuar escrevendo', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => { setAllowLeave(true); repeat(); } },
    ]);
  });

  useEffect(() => {
    if (!isReady || !ownerId) return;
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      const current = isNew ? null : await getSubjectNote(db, ownerId, id);
      if (!isNew && !current) throw new Error('Esta anotação não está disponível nesta conta.');
      const parent = await getSubject(db, ownerId, current?.subjectId ?? subjectId);
      if (!parent) throw new Error('A disciplina desta anotação não está disponível.');
      if (!active) return;
      setNote(current);
      setSubject(parent);
      setTitle(current?.title ?? '');
      setContent(current?.content ?? '');
      setOriginal({ title: current?.title ?? '', content: current?.content ?? '' });
    })().catch((failure) => {
      if (active) { setSubject(null); setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a anotação.'); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, ownerId, isReady, id, subjectId, isNew, loadVersion]);

  function finish() {
    setAllowLeave(true);
    disablePrevention();
    if (router.canGoBack()) router.back();
    else if (subject) router.replace({ pathname: '/subjects/[id]', params: { id: subject.id } });
    else router.replace('/subjects');
  }

  async function save() {
    if (!subject || saving) return;
    if (!title.trim()) { Alert.alert('Falta o título', 'Informe um título para a anotação.'); return; }
    setSaving(true);
    try {
      await saveSubjectNote(db, ownerId, { id: note?.id, subjectId: subject.id, title, content });
      void syncNow();
      finish();
    } catch (failure) {
      Alert.alert('Não foi possível salvar', failure instanceof Error ? failure.message : 'Tente novamente.');
    } finally { setSaving(false); }
  }

  function remove() {
    if (!note || saving) return;
    Alert.alert('Excluir anotação?', 'Ela será removida da lista de anotações desta disciplina.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        setSaving(true);
        void deleteSubjectNote(db, ownerId, note.id).then(() => { void syncNow(); finish(); })
          .catch((failure) => Alert.alert('Não foi possível excluir', failure instanceof Error ? failure.message : 'Tente novamente.'))
          .finally(() => setSaving(false));
      } },
    ]);
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: isNew ? 'Nova anotação' : 'Anotação',
        headerRight: () => note && subject ? <Pressable accessibilityRole="button" accessibilityLabel="Excluir anotação"
          disabled={saving} onPress={remove} style={styles.headerAction}><FontAwesome name="trash-o" size={20} color="#fff" /></Pressable> : null,
      }} />
      {loading ? <ActivityIndicator accessibilityLabel="Carregando anotação" color="#1A4B8C" style={styles.loading} />
        : error || !subject ? <View style={styles.feedback}>
          <EmptyState title="Não foi possível abrir a anotação" description={error ?? 'Anotação indisponível.'} />
          <Pressable accessibilityRole="button" onPress={() => setLoadVersion((value) => value + 1)} style={styles.headerAction}>
            <Text style={styles.link}>Tentar novamente</Text>
          </Pressable>
        </View> : <>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.document}>
            <Text style={styles.breadcrumb}>{subject.name}{subject.archivedAt ? ' · Arquivada' : ''}</Text>
            <TextInput accessibilityLabel="Título da anotação" placeholder="Título da anotação" placeholderTextColor="#969CA5"
              autoFocus={isNew} editable={!saving} value={title} onChangeText={setTitle} style={styles.title} />
            {note && <Text style={styles.date}>Atualizada em {new Date(note.updatedAt).toLocaleString('pt-BR')}</Text>}
            <TextInput accessibilityLabel="Conteúdo da anotação" placeholder="Comece a escrever suas anotações..."
              placeholderTextColor="#969CA5" multiline editable={!saving} value={content} onChangeText={setContent}
              style={styles.body} />
          </ScrollView>
          <SafeAreaView edges={['bottom']} style={styles.footer}>
            <PrimaryButton label="Salvar anotação" onPress={() => void save()} loading={saving} />
          </SafeAreaView>
        </>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  loading: { marginTop: 40 },
  feedback: { padding: 20 },
  document: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 28 },
  breadcrumb: { fontSize: 13, color: '#69717D', marginBottom: 18 },
  title: { color: '#191C1E', fontSize: 26, fontWeight: '700', padding: 0, minHeight: 48, marginBottom: 8 },
  date: { color: '#858B94', fontSize: 12, marginBottom: 14 },
  body: { flexGrow: 1, minHeight: 280, padding: 0, paddingTop: 10, color: '#191C1E', fontSize: 16, lineHeight: 25, textAlignVertical: 'top' },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E0E3E6', backgroundColor: '#fff' },
  headerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  link: { color: '#005DB7', fontWeight: '600' },
});
