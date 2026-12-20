import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { SubjectEditor } from '@/components/SubjectEditor';
import { deleteArchivedSubject, listSubjects } from '@/data/repositories';
import { appAlert as Alert } from '@/features/alert';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { userMessage } from '@/features/userMessage';
import { SUBJECT_COLORS, type SubjectWithSchedule } from '@/types/domain';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function SubjectsScreen() {
  const { ownerId, isReady } = useAuth();
  return <SubjectSession key={JSON.stringify([ownerId, isReady])} />;
}

function SubjectSession() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const router = useRouter();
  const { ownerId, isReady, syncStatus, syncNow, isGuest } = useAuth();
  const [subjects, setSubjects] = useState<SubjectWithSchedule[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const pendingDelete = useRef(false);
  const confirmation = useRef<symbol | null>(null);
  const mounted = useRef(true);
  const focus = useRef<symbol | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useFocusEffect(useCallback(() => {
    focus.current = Symbol();
    return () => { focus.current = null; confirmation.current = null; };
  }, []));

  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (isReady && ownerId) {
      const next = await listSubjects(db, ownerId, showArchived ? 'archived' : 'active');
      if (isCurrent()) setSubjects(next);
    }
  }, [db, isReady, ownerId, showArchived, syncStatus]);
  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: `${ownerId}:${showArchived}` });

  function confirmDelete(subject: SubjectWithSchedule) {
    if (!isReady || !ownerId || !showArchived || !subject.archivedAt || !focus.current || pendingDelete.current || confirmation.current) return;
    const session = focus.current;
    const request = Symbol();
    const dismiss = () => { if (confirmation.current === request) confirmation.current = null; };
    confirmation.current = request;
    const message = `“${subject.name}” e seus horários, atividades e anotações deixarão de aparecer no app. A exclusão não pode ser desfeita pelo app.`;
    Alert.alert('Excluir disciplina arquivada?', isGuest ? message : `${message} A exclusão será enviada na próxima sincronização.`, [
      { text: 'Cancelar', style: 'cancel', onPress: dismiss },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        if (confirmation.current !== request || focus.current !== session || pendingDelete.current) return;
        dismiss();
        void removeSubject(subject.id, session);
      } },
    ], { cancelable: true, onDismiss: dismiss });
  }

  async function removeSubject(id: string, session: symbol) {
    pendingDelete.current = true;
    setDeleting(id);
    try {
      await deleteArchivedSubject(db, ownerId, id);
      if (!mounted.current) return;
      setSubjects((current) => current.filter((subject) => subject.id !== id));
      if (focus.current) void refresh.retry();
      void syncNow().catch(() => undefined);
    } catch (error) {
      if (focus.current === session) Alert.alert('Não foi possível excluir', userMessage(error, 'Tente novamente.'));
    } finally {
      pendingDelete.current = false;
      if (mounted.current) setDeleting(null);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sectionHeader}>
          <Text style={styles.heading}>{showArchived ? 'Disciplinas arquivadas' : 'Minhas disciplinas'}</Text>
          {refresh.loaded && <Text style={styles.count}>{subjects.length}</Text>}
        </View>
        <View style={styles.notebookActions}>
        <Pressable accessibilityRole="button" disabled={Boolean(deleting)} onPress={() => {
          if (pendingDelete.current) return;
          confirmation.current = null;
          refresh.reset();
          setShowArchived((value) => !value);
        }} style={styles.archiveFilter}>
          <Text style={styles.link}>{showArchived ? 'Ver ativas' : 'Ver arquivadas'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Buscar todas as anotações" style={styles.notesAction}
          onPress={() => router.push('/notebooks')}>
          <FontAwesome name="search" size={14} color={palette.secondary} /><Text style={styles.link}>Anotações</Text>
        </Pressable>
        </View>
        {refresh.error && <View style={styles.readFailure}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.status}>
            {refresh.loaded ? 'Não foi possível atualizar as disciplinas.' : 'Não foi possível carregar as disciplinas.'}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente"
            accessibilityState={{ busy: refresh.loading, disabled: refresh.loading }} disabled={refresh.loading}
            onPress={refresh.retryIfIdle} style={styles.retryAction}>
            <Text style={refresh.loading ? styles.status : styles.link}>
              {refresh.loading && !refresh.loaded ? 'Tentando novamente…' : 'Tentar novamente'}
            </Text>
          </Pressable>
        </View>}
        {refresh.loaded && refresh.loading && <Text accessibilityLiveRegion="polite" style={styles.status}>Atualizando disciplinas…</Text>}
        {!refresh.loaded && !refresh.error ? <ActivityIndicator accessibilityLabel="Carregando disciplinas" color={palette.accent} /> :
        !refresh.loaded ? null : subjects.length === 0 ? (
          <View>
            <EmptyState title={showArchived ? 'Nenhuma disciplina arquivada' : 'Sua rotina começa aqui'}
              description={showArchived ? 'Consulte, restaure ou exclua disciplinas arquivadas aqui.' : 'Cadastre uma disciplina de matéria ou do cotidiano.'} />
            {!showArchived && <Pressable accessibilityRole="button" accessibilityLabel="Criar primeira disciplina"
              disabled={!isReady} onPress={() => setCreating(true)} style={[styles.firstSubjectAction, !isReady && { opacity: 0.55 }]}>
              <FontAwesome name="plus" size={14} color={palette.link} />
              <Text style={styles.link}>Criar disciplina</Text>
            </Pressable>}
          </View>
        ) : subjects.map((subject) => {
          const color = SUBJECT_COLORS.find((item) => item.id === subject.colorId)?.value ?? palette.accent;
          return (
            <View key={subject.id} style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Abrir disciplina ${subject.name}`}
                onPress={() => router.push({ pathname: '/subjects/[id]', params: { id: subject.id } })} style={styles.openCard}>
                <View style={[styles.accent, { backgroundColor: color }]} />
                <View style={styles.cardBody}>
                  <Text style={styles.subjectName}>{subject.name}</Text>
                  {subject.kind === 'academic' && subject.teacher ? <Text style={styles.teacher}>Prof. {subject.teacher}</Text> : null}
                  <View style={styles.pills}>
                    <Text style={styles.pill}>{subject.kind === 'academic' ? 'Matéria' : 'Cotidiano'}</Text>
                    {subject.schedule.map((slot) => (
                      <Text key={slot.id} style={styles.pill}>{WEEKDAYS[slot.weekday]} • {slot.startTime}</Text>
                    ))}
                    {subject.schedule.length === 0 ? <Text style={styles.noSchedule}>Sem horários cadastrados</Text> : null}
                  </View>
                </View>
              </Pressable>
              {showArchived && subject.archivedAt && <Pressable accessibilityRole="button" accessibilityLabel={`Excluir disciplina ${subject.name}`}
                accessibilityState={{ busy: deleting === subject.id, disabled: Boolean(deleting) }} disabled={Boolean(deleting)}
                onPress={() => confirmDelete(subject)} style={styles.deleteAction}>
                <FontAwesome name="trash-o" size={15} color={palette.danger} />
                <Text style={styles.deleteText}>{deleting === subject.id ? 'Excluindo…' : 'Excluir'}</Text>
              </Pressable>}
            </View>
          );
        })}
        {!showArchived && subjects.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Adicionar disciplina" disabled={!isReady}
          onPress={() => setCreating(true)} style={[styles.addButton, !isReady && { opacity: 0.55 }]}>
          <FontAwesome name="plus" size={20} color={palette.onPrimary} />
        </Pressable>}
      </ScrollView>
      {creating && <SubjectEditor onClose={() => setCreating(false)} onSaved={refresh.retry} />}
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 16, paddingBottom: 28, gap: 13 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 3 },
  heading: { flexShrink: 1, color: palette.text, fontSize: 20, fontWeight: '700' },
  count: { color: palette.onPrimary, backgroundColor: palette.primary, overflow: 'hidden', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 3, fontWeight: '700' },
  card: { backgroundColor: palette.card, borderRadius: 16, overflow: 'hidden', elevation: 2 },
  openCard: { minHeight: 108, flexDirection: 'row' },
  deleteAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 16, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  deleteText: { color: palette.danger, fontWeight: '600' },
  accent: { width: 7 },
  cardBody: { flex: 1, padding: 16, gap: 10 },
  subjectName: { color: palette.text, fontSize: 17, fontWeight: '700' },
  teacher: { color: palette.muted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { color: palette.muted, backgroundColor: palette.raised, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 5, fontSize: 12 },
  noSchedule: { color: palette.muted, fontSize: 12 },
  addButton: { alignSelf: 'flex-end', width: 54, height: 54, borderRadius: 16, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center', elevation: 3, marginTop: 4 },
  archiveFilter: { alignSelf: 'flex-start', paddingVertical: 8 },
  notebookActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  notesAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  firstSubjectAction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 8 },
  readFailure: { gap: 2 },
  retryAction: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  status: { color: palette.muted },
  link: { color: palette.link, fontWeight: '600' },
});
