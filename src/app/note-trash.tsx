import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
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
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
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
      setError(userMessage(failure, 'Não foi possível restaurar. Tente novamente.'));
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
      {loading ? <ActivityIndicator accessibilityLabel="Carregando lixeira" color={palette.accent} />
        : error && notes.length === 0 ? null
        : notes.length === 0 ? <EmptyState title="Sua lixeira está vazia" description="As anotações excluídas aparecem aqui para recuperação." />
        : notes.map((note) => <View key={note.id} style={styles.note}>
          <FontAwesome name="file-text-o" size={18} color={palette.muted} />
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

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 20, paddingBottom: 36, gap: 14 },
  description: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  body: { flex: 1, gap: 5 },
  title: { color: palette.text, fontSize: 16, fontWeight: '600' },
  date: { color: palette.muted, fontSize: 11 },
  restore: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  link: { color: palette.link, fontSize: 13, paddingVertical: 8 },
  feedback: { gap: 6 },
  error: { color: palette.danger, fontSize: 13 },
});
