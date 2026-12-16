import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { listTrashedNotes, restoreTrashedNote, type TrashedNote } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';

export default function NoteTrashScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { ownerId, isReady, syncStatus, syncNow } = useAuth();
  const [notes, setNotes] = useState<TrashedNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const restoringRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!isReady || !ownerId) return;
    try { setNotes(await listTrashedNotes(db, ownerId)); setError(null); }
    catch { setError('Não foi possível carregar a lixeira. Tente novamente.'); }
    finally { setLoading(false); }
  }, [db, ownerId, isReady, syncStatus]);
  useTaskRefresh(reload);

  async function restore(note: TrashedNote) {
    if (!ownerId || restoringRef.current) return;
    restoringRef.current = true;
    setRestoring(note.id);
    try {
      await restoreTrashedNote(db, ownerId, note.id);
      setNotes((current) => current.filter((item) => item.id !== note.id));
      setError(null);
      void syncNow().catch(() => undefined);
      router.push({ pathname: '/notes/[id]', params: { id: note.id } });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível restaurar. Tente novamente.');
    } finally { restoringRef.current = false; setRestoring(null); }
  }

  return <View style={styles.screen}>
    <Stack.Screen options={{ title: 'Lixeira de anotações' }} />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.description}>As páginas ficam aqui até você restaurá-las. As subpáginas continuam disponíveis nos cadernos.</Text>
      {error && <View style={styles.feedback}>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => void reload()}><Text style={styles.link}>Tentar novamente</Text></Pressable>
      </View>}
      {loading ? <ActivityIndicator accessibilityLabel="Carregando lixeira" color="#1A4B8C" />
        : notes.length === 0 ? <EmptyState title="Sua lixeira está vazia" description="As anotações excluídas aparecem aqui para recuperação." />
        : notes.map((note) => <View key={note.id} style={styles.note}>
          <FontAwesome name="file-text-o" size={18} color="#69717D" />
          <View style={styles.body}>
            <Text style={styles.title}>{note.title}</Text>
            <Text style={styles.description}>{note.subjectName}{note.subjectArchivedAt ? ' · Arquivada' : ''}</Text>
            <Text style={styles.date}>Excluída em {new Date(note.deletedAt).toLocaleString('pt-BR')}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Restaurar anotação ${note.title}`}
            disabled={Boolean(restoring)} onPress={() => void restore(note)} style={styles.restore}>
            <Text style={styles.link}>{restoring === note.id ? 'Restaurando…' : 'Restaurar'}</Text>
          </Pressable>
        </View>)}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 20, paddingBottom: 36, gap: 14 },
  description: { color: '#69717D', fontSize: 13, lineHeight: 20 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E0E3E6' },
  body: { flex: 1, gap: 5 },
  title: { color: '#191C1E', fontSize: 16, fontWeight: '600' },
  date: { color: '#69717D', fontSize: 11 },
  restore: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  link: { color: '#005DB7', fontSize: 13, paddingVertical: 8 },
  feedback: { gap: 6 },
  error: { color: '#BA1A1A', fontSize: 13 },
});
