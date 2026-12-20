import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { listTrashedNotes, restoreTrashedNote, type TrashedNote } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';

export default function NoteTrashScreen() {
  const { ownerId } = useAuth();
  return <NoteTrash key={ownerId} />;
}

function NoteTrash() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const router = useRouter();
  const { ownerId, isReady, syncStatus, syncNow } = useAuth();
  const [notes, setNotes] = useState<TrashedNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const restoringRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [restoreFailure, setRestoreFailure] = useState<{ note: TrashedNote; message: string } | null>(null);
  const readVersion = useRef(0);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; readVersion.current++; }; }, []);
  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (!isReady || !ownerId || restoringRef.current) return;
    const version = ++readVersion.current;
    const canApply = () => active.current && isCurrent() && readVersion.current === version;
    setRefreshing(true);
    try {
      const next = await listTrashedNotes(db, ownerId);
      if (canApply()) { setNotes(next); setError(null); }
    }
    catch { if (canApply()) setError('Não foi possível carregar a lixeira. Tente novamente.'); }
    finally { if (canApply()) { setLoading(false); setRefreshing(false); } }
  }, [db, ownerId, isReady, syncStatus]);
  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: ownerId ?? '' });

  async function restore(note: TrashedNote) {
    if (!isReady || !ownerId || restoringRef.current || !active.current) return;
    restoringRef.current = true;
    readVersion.current++;
    setRefreshing(false);
    setRestoring(note.id);
    try {
      await restoreTrashedNote(db, ownerId, note.id);
      if (!active.current) return;
      readVersion.current++;
      setNotes((current) => current.filter((item) => item.id !== note.id));
      setRestoreFailure(null);
      void syncNow().catch(() => undefined);
      router.push({ pathname: '/notes/[id]', params: { id: note.id } });
    } catch (failure) {
      if (active.current) setRestoreFailure({ note, message: userMessage(failure, 'Não foi possível restaurar. Tente novamente.') });
    } finally { restoringRef.current = false; if (active.current) setRestoring(null); }
  }

  return <View style={styles.screen}>
    <Stack.Screen options={{ title: 'Lixeira de anotações' }} />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.description}>As páginas ficam aqui até você restaurá-las. As subpáginas continuam disponíveis nos cadernos.</Text>
      {error && <View style={styles.feedback}>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <Pressable accessibilityRole="button" disabled={refreshing || Boolean(restoring)} onPress={() => void refresh.retry()}><Text style={styles.link}>Tentar novamente</Text></Pressable>
      </View>}
      {restoreFailure && <View style={styles.feedback}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{restoreFailure.message}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Tentar restaurar ${restoreFailure.note.title} novamente`}
          disabled={Boolean(restoring)} onPress={() => void restore(restoreFailure.note)}><Text style={styles.link}>Tentar restaurar novamente</Text></Pressable>
      </View>}
      {refreshing && !loading && <Text accessibilityLiveRegion="polite" style={styles.description}>Atualizando lixeira…</Text>}
      {loading ? <ActivityIndicator accessibilityLabel="Carregando lixeira" color={palette.accent} />
        : (error || restoreFailure || refreshing) && notes.length === 0 ? null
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
