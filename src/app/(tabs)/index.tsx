import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import Checkbox from 'expo-checkbox';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState } from '@/components/EmptyState';
import { useSQLiteContext } from 'expo-sqlite';
import { listDaySchedule, listTasks, setTaskCompleted } from '@/data/repositories';
import { appAlert, confirmTaskCompletion } from '@/features/alert';
import { useAuth } from '@/features/auth/AuthProvider';
import { displayColor, type TaskWithSubject } from '@/types/domain';
import { refreshRecurringTasks } from '@/data/recurringTasks';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { TaskSession } from '@/features/TaskSession';
import { mixColor, readableColor, textOnColor } from '@/data/themeContrast';

const DAY_NAMES = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function HomeScreen() {
  const { ownerId, isReady } = useAuth();
  return <HomeDay key={JSON.stringify([ownerId, isReady])} />;
}

function HomeDay() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus, syncNow } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [schedule, setSchedule] = useState<Awaited<ReturnType<typeof listDaySchedule>>>([]);
  const [tasks, setTasks] = useState<TaskWithSubject[]>([]);
  const [openTask, setOpenTask] = useState<TaskWithSubject | null>(null);
  const session = useRef(0);
  const confirming = useRef<object | null>(null);
  const pending = useRef(new Set<string>());
  const [updating, setUpdating] = useState(new Set<string>());
  useFocusEffect(useCallback(() => () => { session.current++; confirming.current = null; }, []));

  const dateLabel = useMemo(() =>
    `${DAY_NAMES[selectedDate.getDay()]}, ${selectedDate.getDate()} ${MONTH_NAMES[selectedDate.getMonth()]}`,
  [selectedDate]);

  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (!isReady || !ownerId) return;
    await refreshRecurringTasks(db, ownerId, localDateKey(selectedDate));
    const [nextSchedule, allTasks] = await Promise.all([
      listDaySchedule(db, ownerId, selectedDate.getDay()), listTasks(db, ownerId),
    ]);
    if (!isCurrent()) return;
    setSchedule(nextSchedule);
    setTasks(allTasks.filter((task) => (task.status === 'pending' || task.status === 'completed') && task.dueDate === localDateKey(selectedDate)));
  }, [db, isReady, ownerId, selectedDate, syncStatus]);

  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: `${ownerId}:${localDateKey(selectedDate)}` });

  function shiftDate(days: number) {
    session.current++;
    confirming.current = null;
    refresh.reset();
    setSelectedDate((current) => {
      const next = new Date(current);
      next.setDate(next.getDate() + days);
      return next;
    });
  }

  function toggleTask(task: TaskWithSubject, completed: boolean) {
    if (pending.current.has(task.id) || confirming.current || completed === task.completed) return;
    const version = session.current;
    async function update() {
      if (version !== session.current || pending.current.has(task.id)) return;
      pending.current.add(task.id);
      setUpdating(new Set(pending.current));
      try {
        await setTaskCompleted(db, ownerId, task.id, completed);
        if (version !== session.current) return;
        setTasks((previous) => previous.map((entry) => entry.id === task.id ? { ...entry, completed, status: completed ? 'completed' : 'pending' } : entry));
        void syncNow().catch(() => undefined);
        await refresh.retry();
      } catch {
        if (version === session.current) appAlert.alert('Não foi possível atualizar a atividade', 'Tente novamente.');
      } finally {
        pending.current.delete(task.id);
        setUpdating(new Set(pending.current));
      }
    }
    if (!completed) { void update(); return; }
    const token = {};
    confirming.current = token;
    const clear = () => { if (confirming.current === token) confirming.current = null; };
    confirmTaskCompletion(task.title, () => {
      if (confirming.current !== token) return;
      clear();
      void update();
    }, clear);
  }

  return (<>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.dateCard}>
        <Pressable accessibilityLabel="Dia anterior" onPress={() => shiftDate(-1)} style={styles.dateButton}>
          <FontAwesome name="angle-left" size={25} color={palette.text} />
        </Pressable>
        <Text style={styles.dateText}>{dateLabel}</Text>
        <Pressable accessibilityLabel="Próximo dia" onPress={() => shiftDate(1)} style={styles.dateButton}>
          <FontAwesome name="angle-right" size={25} color={palette.text} />
        </Pressable>
      </View>

      {refresh.error && <View style={styles.readFailure}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.status}>
          {refresh.loaded ? 'Não foi possível atualizar a rotina deste dia.' : 'Não foi possível carregar a rotina deste dia.'}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente"
          accessibilityState={{ busy: refresh.loading, disabled: refresh.loading }} disabled={refresh.loading}
          onPress={refresh.retryIfIdle} style={styles.retryAction}>
          <Text style={refresh.loading ? styles.status : styles.retryText}>
            {refresh.loading && !refresh.loaded ? 'Tentando novamente…' : 'Tentar novamente'}
          </Text>
        </Pressable>
      </View>}
      {refresh.loaded && refresh.loading && <Text accessibilityLiveRegion="polite" style={styles.status}>Atualizando rotina…</Text>}
      {!refresh.loaded && !refresh.error && <ActivityIndicator accessibilityLabel="Carregando rotina" color={palette.accent} />}
      {refresh.loaded && <>
      <Text style={styles.sectionTitle}>Disciplinas</Text>
      {schedule.length === 0 ? (
        <EmptyState title="Sem horários neste dia" description="Nenhuma disciplina tem horário programado para esta data." />
      ) : schedule.map((slot) => {
        const color = displayColor(slot.subjectColorId, palette.accent);
        return (
          <Pressable key={slot.id} accessibilityRole="button" accessibilityLabel={`Abrir disciplina ${slot.subjectName}`}
            onPress={() => router.push({ pathname: '/subjects/[id]', params: { id: slot.subjectId } })} style={styles.classCard}>
            <View style={[styles.classAccent, { backgroundColor: color }]} />
            <View style={styles.timeColumn}>
              <Text style={styles.time}>{slot.startTime}</Text>
              <Text style={styles.timeEnd}>{slot.endTime}</Text>
            </View>
            <View style={styles.separator} />
            <View style={styles.classInfo}>
              <Text style={styles.subjectName}>{slot.subjectName}</Text>
              <View style={styles.details}>
                {slot.room ? <Text style={styles.room}><FontAwesome name="building-o" size={11} color={palette.onPrimary} /> {slot.room}</Text> : null}
                {slot.teacher ? <Text style={styles.teacher}>Prof. {slot.teacher}</Text> : null}
              </View>
            </View>
          </Pressable>
        );
      })}

      <View style={styles.taskHeading}>
        <Text style={styles.sectionTitle}>{localDateKey(selectedDate) === localDateKey(new Date()) ? 'Atividades para hoje' : 'Atividades do dia'}</Text>
        <Text style={styles.taskCount}>{tasks.length}</Text>
      </View>
      {tasks.length === 0 ? (
        <Text style={styles.noTasks}>Nenhuma atividade para esta data.</Text>
      ) : [...tasks].sort((a, b) => Number(a.completed) - Number(b.completed)).map((task) => {
        const color = displayColor(task.colorId, palette.accent);
        return (
          <View key={task.id} style={[styles.taskCard, task.completed && styles.completedCard]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir atividade ${task.title}`}
              accessibilityHint={task.completed ? 'Concluída' : undefined} style={styles.taskBody} onPress={() => setOpenTask(task)}>
              <View style={[styles.taskDot, { backgroundColor: color }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.taskTitle, task.completed && styles.completedTitle]}>{task.title}</Text>
                <Text style={[styles.taskSubject, task.completed && styles.completedSubject]}>{task.subjectName}</Text>
                {task.completed && <Text style={styles.completedBadge}>Concluída</Text>}
              </View>
            </Pressable>
            <Checkbox accessibilityLabel={`${task.completed ? 'Reabrir' : 'Concluir'} ${task.title}`} value={task.completed}
              disabled={updating.has(task.id)} accessibilityState={{ busy: updating.has(task.id), disabled: updating.has(task.id) }}
              color={task.completed ? styles.completedBadge.backgroundColor : undefined} onValueChange={(value) => toggleTask(task, value)} />
          </View>
        );
      })}
      </>}
    </ScrollView>
    <TaskSession overlay={{ activity: openTask, onDismiss: () => setOpenTask(null), onChanged: refresh.retry }} />
  </>);
}

const createStyles = (palette: Palette) => {
  const completedBackground = mixColor(palette.card, palette.success, 0.12);
  const completedAccent = readableColor(palette.success, completedBackground, 3);
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 16, paddingBottom: 26, gap: 12 },
  dateCard: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: palette.card, borderRadius: 14, elevation: 1 },
  dateButton: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  dateText: { color: palette.accent, fontWeight: '700', fontSize: 17, textTransform: 'capitalize' },
  readFailure: { gap: 2 },
  retryAction: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  retryText: { color: palette.link, fontWeight: '600' },
  status: { color: palette.muted },
  sectionTitle: { color: palette.text, fontSize: 19, fontWeight: '700', marginTop: 6 },
  classCard: { minHeight: 88, flexDirection: 'row', backgroundColor: palette.card, borderRadius: 13, overflow: 'hidden', elevation: 1 },
  classAccent: { width: 6 },
  timeColumn: { width: 76, justifyContent: 'center', alignItems: 'center', gap: 6 },
  time: { color: palette.text, fontSize: 15, fontWeight: '600' },
  timeEnd: { color: palette.muted, fontSize: 12 },
  separator: { width: 1, backgroundColor: palette.border, marginVertical: 15 },
  classInfo: { flex: 1, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  subjectName: { color: palette.text, fontSize: 17, fontWeight: '700' },
  details: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  room: { color: palette.onPrimary, backgroundColor: palette.primary, overflow: 'hidden', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12 },
  teacher: { color: palette.muted, fontSize: 12 },
  taskHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskCount: { color: palette.onPrimary, backgroundColor: palette.primary, overflow: 'hidden', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, fontWeight: '700' },
  noTasks: { color: palette.muted, backgroundColor: palette.surface, padding: 15, borderRadius: 12 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: palette.card, padding: 15, borderRadius: 12, elevation: 1 },
  taskBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  taskDot: { width: 9, height: 35, borderRadius: 5 },
  taskTitle: { color: palette.text, fontWeight: '600', fontSize: 15 },
  completedCard: { backgroundColor: completedBackground },
  completedTitle: { textDecorationLine: 'line-through', color: readableColor(palette.text, completedBackground) },
  taskSubject: { color: palette.muted, fontSize: 12, marginTop: 3 },
  completedSubject: { color: readableColor(palette.muted, completedBackground) },
  completedBadge: { alignSelf: 'flex-start', marginTop: 6, paddingVertical: 2, paddingHorizontal: 7, borderRadius: 6,
    backgroundColor: completedAccent, color: textOnColor(completedAccent), fontSize: 12, fontWeight: '700' },
  });
};
