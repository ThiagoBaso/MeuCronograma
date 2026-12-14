import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { SubjectEditor } from '@/components/SubjectEditor';
import { getSubject } from '@/data/repositories';
import { listSubjectNotes } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { SUBJECT_COLORS, type SubjectNote, type SubjectWithSchedule } from '@/types/domain';

function normalized(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export default function SubjectScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus } = useAuth();
  const [subject, setSubject] = useState<SubjectWithSchedule | null>(null);
  const [notes, setNotes] = useState<SubjectNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');

  const reload = useCallback(async () => {
    if (!isReady || !ownerId) return;
    try {
      const [nextSubject, nextNotes] = await Promise.all([
        getSubject(db, ownerId, id), listSubjectNotes(db, ownerId, id),
      ]);
      setSubject(nextSubject);
      setNotes(nextNotes);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível carregar a disciplina.');
    } finally { setLoading(false); }
  }, [db, ownerId, isReady, id, syncStatus]);
  useTaskRefresh(reload);

  const filtered = useMemo(() => {
    const needle = normalized(query.trim());
    return notes.filter((note) => normalized(`${note.title}\n${note.content}`).includes(needle));
  }, [notes, query]);
  const color = SUBJECT_COLORS.find((item) => item.id === subject?.colorId)?.value ?? '#1A4B8C';

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Disciplina' }} />
      {loading ? <ActivityIndicator accessibilityLabel="Carregando disciplina" style={styles.loading} color="#1A4B8C" />
        : error ? <View style={styles.feedback}>
          <EmptyState title="Não foi possível carregar" description={error} />
          <Pressable accessibilityRole="button" onPress={() => void reload()} style={styles.action}><Text style={styles.link}>Tentar novamente</Text></Pressable>
        </View> : !subject ? <View style={styles.feedback}>
          <EmptyState title="Disciplina não encontrada" description="Esta disciplina não está disponível nesta conta." />
        </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.subjectHeader}>
            <View style={[styles.subjectIcon, { backgroundColor: `${color}18` }]}>
              <FontAwesome name={subject.kind === 'academic' ? 'book' : 'folder-open-o'} size={22} color={color} />
            </View>
            <View style={styles.subjectInfo}>
              <Text style={styles.subjectName}>{subject.name}</Text>
              <Text style={styles.muted}>{subject.kind === 'academic' ? 'Matéria' : 'Cotidiano'}{subject.archivedAt ? ' · Arquivada' : ''}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Editar disciplina" onPress={() => setEditing(true)} style={styles.editAction}>
              <FontAwesome name="pencil" size={13} color="#005DB7" /><Text style={styles.link}>Editar</Text>
            </Pressable>
          </View>
          {subject.kind === 'academic' && subject.teacher && <Text style={styles.teacher}>Prof. {subject.teacher}</Text>}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Anotações <Text style={styles.count}>{notes.length}</Text></Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Nova anotação da disciplina" style={styles.action}
              onPress={() => router.push({ pathname: '/notes/[id]', params: { id: 'new', subjectId: subject.id } })}>
              <FontAwesome name="plus" size={12} color="#005DB7" /><Text style={styles.link}>Nova anotação</Text>
            </Pressable>
          </View>
          <View style={styles.search}>
            <FontAwesome name="search" size={14} color="#69717D" />
            <TextInput accessibilityLabel="Buscar anotações" placeholder="Buscar anotações" placeholderTextColor="#858B94"
              value={query} onChangeText={setQuery} style={styles.searchInput} />
          </View>
          {filtered.length === 0 ? <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{query.trim() ? 'Nenhuma anotação encontrada' : 'Seu caderno começa aqui'}</Text>
            <Text style={styles.muted}>{query.trim() ? 'Tente outro título ou trecho do conteúdo.' : 'Crie páginas para registrar suas aulas, resumos e ideias.'}</Text>
          </View> : filtered.map((note) => <Pressable key={note.id} accessibilityRole="button" accessibilityLabel={`Abrir anotação ${note.title}`}
            onPress={() => router.push({ pathname: '/notes/[id]', params: { id: note.id } })} style={styles.noteRow}>
            <FontAwesome name="file-text-o" size={19} color="#69717D" style={styles.noteIcon} />
            <View style={styles.noteInfo}>
              <Text style={styles.noteTitle}>{note.title}</Text>
              {note.content.trim() ? <Text style={styles.preview} numberOfLines={2}>{note.content.trim().replace(/\s+/g, ' ')}</Text> : null}
              <Text style={styles.date}>Atualizada em {new Date(note.updatedAt).toLocaleDateString('pt-BR')}</Text>
            </View>
            <FontAwesome name="angle-right" size={18} color="#969CA5" />
          </Pressable>)}
        </ScrollView>}
      {editing && subject && <SubjectEditor subject={subject} onClose={() => setEditing(false)} onSaved={reload} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 20, paddingBottom: 32 },
  loading: { marginTop: 40 },
  feedback: { padding: 20 },
  subjectHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  subjectIcon: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  subjectInfo: { flex: 1, gap: 4 },
  subjectName: { fontSize: 24, fontWeight: '700', color: '#191C1E' },
  muted: { color: '#69717D', fontSize: 13, lineHeight: 20 },
  teacher: { color: '#69717D', fontSize: 14, marginTop: 12 },
  editAction: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 4 },
  action: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 44, alignSelf: 'flex-start' },
  link: { color: '#005DB7', fontSize: 13, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 28, marginBottom: 10 },
  sectionTitle: { color: '#191C1E', fontSize: 18, fontWeight: '600', flexShrink: 1 },
  count: { color: '#858B94', fontSize: 14, fontWeight: '400' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F1F3F6', borderRadius: 10, paddingHorizontal: 12 },
  searchInput: { flex: 1, minHeight: 44, color: '#191C1E', fontSize: 14 },
  empty: { gap: 6, paddingVertical: 32 },
  emptyTitle: { color: '#434750', fontSize: 16, fontWeight: '600' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E0E3E6' },
  noteIcon: { alignSelf: 'flex-start', marginTop: 2 },
  noteInfo: { flex: 1, gap: 5 },
  noteTitle: { color: '#191C1E', fontSize: 16, fontWeight: '600' },
  preview: { color: '#69717D', fontSize: 14, lineHeight: 20 },
  date: { color: '#858B94', fontSize: 12 },
});
