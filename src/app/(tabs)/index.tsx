import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EmptyState } from '@/components/EmptyState';
import { useSQLiteContext } from 'expo-sqlite';
import { listDaySchedule, listTasks } from '@/data/repositories';
import { useAuth } from '@/features/auth/AuthProvider';
import { SUBJECT_COLORS, type TaskWithSubject } from '@/types/domain';
import { refreshRecurringTasks } from '@/data/recurringTasks';
import { useTaskRefresh } from '@/features/useTaskRefresh';

const DAY_NAMES = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function HomeScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [schedule, setSchedule] = useState<Awaited<ReturnType<typeof listDaySchedule>>>([]);
  const [tasks, setTasks] = useState<TaskWithSubject[]>([]);

  const dateLabel = useMemo(() =>
    `${DAY_NAMES[selectedDate.getDay()]}, ${selectedDate.getDate()} ${MONTH_NAMES[selectedDate.getMonth()]}`,
  [selectedDate]);

  const reload = useCallback(async () => {
    if (!isReady || !ownerId) return;
    await refreshRecurringTasks(db, ownerId, localDateKey(selectedDate));
    const [nextSchedule, allTasks] = await Promise.all([
      listDaySchedule(db, ownerId, selectedDate.getDay()), listTasks(db, ownerId),
    ]);
    setSchedule(nextSchedule);
    setTasks(allTasks.filter((task) => task.status === 'pending' && task.dueDate === localDateKey(selectedDate)));
  }, [db, isReady, ownerId, selectedDate, syncStatus]);

  useTaskRefresh(reload);

  function shiftDate(days: number) {
    setSelectedDate((current) => {
      const next = new Date(current);
      next.setDate(next.getDate() + days);
      return next;
    });
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.dateCard}>
        <Pressable accessibilityLabel="Dia anterior" onPress={() => shiftDate(-1)} style={styles.dateButton}>
          <FontAwesome name="angle-left" size={25} color="#434750" />
        </Pressable>
        <Text style={styles.dateText}>{dateLabel}</Text>
        <Pressable accessibilityLabel="Próximo dia" onPress={() => shiftDate(1)} style={styles.dateButton}>
          <FontAwesome name="angle-right" size={25} color="#434750" />
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Disciplinas</Text>
      {schedule.length === 0 ? (
        <EmptyState title="Sem aulas neste dia" description="Cadastre suas disciplinas e horários para montar sua rotina." />
      ) : schedule.map((slot) => {
        const color = SUBJECT_COLORS.find((item) => item.id === slot.subjectColorId)?.value ?? '#1A4B8C';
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
                {slot.room ? <Text style={styles.room}><FontAwesome name="building-o" size={11} color="#99BDFF" /> {slot.room}</Text> : null}
                {slot.teacher ? <Text style={styles.teacher}>Prof. {slot.teacher}</Text> : null}
              </View>
            </View>
          </Pressable>
        );
      })}

      <View style={styles.taskHeading}>
        <Text style={styles.sectionTitle}>Atividades para hoje</Text>
        <Text style={styles.taskCount}>{tasks.length}</Text>
      </View>
      {tasks.length === 0 ? (
        <Text style={styles.noTasks}>Nenhuma atividade pendente para esta data.</Text>
      ) : tasks.map((task) => {
        const color = SUBJECT_COLORS.find((item) => item.id === task.colorId)?.value ?? '#1A4B8C';
        return (
          <View key={task.id} style={styles.taskCard}>
            <View style={[styles.taskDot, { backgroundColor: color }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.taskTitle}>{task.title}</Text>
              <Text style={styles.taskSubject}>{task.subjectName}</Text>
            </View>
            <FontAwesome name="calendar-check-o" size={17} color="#1A4B8C" />
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F7FA' },
  content: { padding: 16, paddingBottom: 26, gap: 12 },
  dateCard: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', borderRadius: 14, elevation: 1 },
  dateButton: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  dateText: { color: '#00346D', fontWeight: '700', fontSize: 17, textTransform: 'capitalize' },
  sectionTitle: { color: '#191C1E', fontSize: 19, fontWeight: '700', marginTop: 6 },
  classCard: { minHeight: 88, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 13, overflow: 'hidden', elevation: 1 },
  classAccent: { width: 6 },
  timeColumn: { width: 76, justifyContent: 'center', alignItems: 'center', gap: 6 },
  time: { color: '#434750', fontSize: 15, fontWeight: '600' },
  timeEnd: { color: '#747A83', fontSize: 12 },
  separator: { width: 1, backgroundColor: '#E3E5E9', marginVertical: 15 },
  classInfo: { flex: 1, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  subjectName: { color: '#191C1E', fontSize: 17, fontWeight: '700' },
  details: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  room: { color: '#99BDFF', backgroundColor: '#1A4B8C', overflow: 'hidden', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12 },
  teacher: { color: '#737982', fontSize: 12 },
  taskHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskCount: { color: '#fff', backgroundColor: '#0061B7', overflow: 'hidden', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, fontWeight: '700' },
  noTasks: { color: '#69717D', backgroundColor: '#fff', padding: 15, borderRadius: 12 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#fff', padding: 15, borderRadius: 12, elevation: 1 },
  taskDot: { width: 9, height: 35, borderRadius: 5 },
  taskTitle: { color: '#191C1E', fontWeight: '600', fontSize: 15 },
  taskSubject: { color: '#69717D', fontSize: 12, marginTop: 3 },
});
