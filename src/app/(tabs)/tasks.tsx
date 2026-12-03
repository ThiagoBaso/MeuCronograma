import Checkbox from 'expo-checkbox';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { ColorOptions } from '@/components/ColorOptions';
import { EmptyState } from '@/components/EmptyState';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useSQLiteContext } from 'expo-sqlite';
import { deleteTask, listSubjects, listTasks, saveTask, setTaskCompleted } from '@/data/repositories';
import { formatDateDisplay, parseDateInput, toDateInput } from '@/data/time';
import { useAuth } from '@/features/auth/AuthProvider';
import { SUBJECT_COLORS, type ColorId, type SubjectWithSchedule, type TaskWithSubject } from '@/types/domain';

export default function TasksScreen() {
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const [tasks, setTasks] = useState<TaskWithSubject[]>([]);
  const [subjects, setSubjects] = useState<SubjectWithSchedule[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<TaskWithSubject | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDateInput, setDueDateInput] = useState(toDateInput(new Date()));
  const [subjectId, setSubjectId] = useState('');
  const [colorId, setColorId] = useState<ColorId>('red');
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (!isReady || !ownerId) return;
    const [nextTasks, nextSubjects] = await Promise.all([
      listTasks(db, ownerId, showCompleted ? 'completed' : 'pending'), listSubjects(db, ownerId),
    ]);
    setTasks(nextTasks);
    setSubjects(nextSubjects);
  }, [db, isReady, ownerId, showCompleted]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  function openForm(task?: TaskWithSubject) {
    setEditing(task ?? null);
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setDueDateInput(task ? formatDateDisplay(task.dueDate) : toDateInput(new Date()));
    setSubjectId(task?.subjectId ?? subjects[0]?.id ?? '');
    setColorId(task?.colorId ?? 'red');
    setVisible(true);
  }

  async function save() {
    if (!ownerId) return;
    const dueDate = parseDateInput(dueDateInput);
    if (!title.trim()) { Alert.alert('Falta o título', 'Informe o nome da atividade.'); return; }
    if (!subjectId) { Alert.alert('Selecione uma disciplina', 'Cadastre uma disciplina antes de criar atividades.'); return; }
    if (!dueDate) { Alert.alert('Data inválida', 'Informe a data no formato DD/MM/AAAA.'); return; }

    setSaving(true);
    try {
      await saveTask(db, ownerId, {
        id: editing?.id, title, description, dueDate, subjectId, colorId,
        completed: editing?.completed ?? false,
      });
      setVisible(false);
      await reload();
      void syncNow();
    } catch (error) {
      Alert.alert('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  function remove(task: TaskWithSubject) {
    Alert.alert('Excluir atividade?', 'Ela será removida das listas e sincronizada com sua conta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        void deleteTask(db, ownerId, task.id).then(() => {
          setVisible(false);
          return reload();
        }).then(syncNow).catch((error) =>
          Alert.alert('Não foi possível excluir', error instanceof Error ? error.message : 'Tente novamente.'),
        );
      } },
    ]);
  }

  async function toggle(task: TaskWithSubject, completed: boolean) {
    await setTaskCompleted(db, ownerId, task.id, completed);
    await reload();
    void syncNow();
  }

  return (
    <View style={styles.screen}>
      <View style={styles.summary}>
        <View>
          <Text style={styles.summaryTitle}>Status geral</Text>
          <Text style={styles.summaryText}>{tasks.length} atividades {showCompleted ? 'concluídas' : 'pendentes'}</Text>
        </View>
        <View style={styles.summaryIcon}><FontAwesome name="list-alt" size={22} color="#9C000F" /></View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {tasks.length === 0 ? (
          <EmptyState
            title={showCompleted ? 'Nenhuma atividade concluída' : 'Nenhuma atividade por enquanto'}
            description={showCompleted ? 'As atividades concluídas aparecerão aqui.' : 'Adicione uma atividade para acompanhar seus prazos.'}
          />
        ) : tasks.map((task) => {
          const subjectColor = SUBJECT_COLORS.find((color) => color.id === task.subjectColorId)?.value ?? '#1A4B8C';
          const taskColor = SUBJECT_COLORS.find((color) => color.id === task.colorId)?.value ?? '#1A4B8C';
          return (
            <View key={task.id} style={styles.card}>
              <View style={[styles.accent, { backgroundColor: taskColor }]} />
              <Pressable style={styles.cardBody} onPress={() => openForm(task)}>
                <View style={[styles.subjectTag, { backgroundColor: `${subjectColor}24` }]}>
                  <Text style={[styles.subjectText, { color: subjectColor }]} numberOfLines={1}>{task.subjectName}</Text>
                </View>
                <Text style={[styles.taskTitle, task.completed && styles.completedTitle]}>{task.title}</Text>
                {task.description ? <Text style={styles.description} numberOfLines={2}>{task.description}</Text> : null}
                <Text style={styles.date}><FontAwesome name="calendar-o" size={13} color="#505761" />  {formatDateDisplay(task.dueDate)}</Text>
              </Pressable>
              <Checkbox
                accessibilityLabel={`${task.completed ? 'Reabrir' : 'Concluir'} ${task.title}`}
                value={task.completed}
                onValueChange={(value) => void toggle(task, value)}
                color={task.completed ? '#1A4B8C' : undefined}
                style={styles.checkbox}
              />
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.secondaryButton} onPress={() => setShowCompleted((value) => !value)}>
          <Text style={styles.secondaryText}>{showCompleted ? 'Ver pendentes' : 'Ver concluídas'}</Text>
        </Pressable>
        <Pressable disabled={!isReady} style={[styles.addButton, !isReady && { opacity: 0.55 }]} onPress={() => {
          if (subjects.length === 0) {
            Alert.alert('Cadastre uma disciplina', 'Uma atividade precisa estar associada a uma disciplina.');
            return;
          }
          openForm();
        }}>
          <FontAwesome name="plus" size={18} color="#fff" />
        </Pressable>
      </View>

      <Modal visible={visible} animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setVisible(false)}><Text style={styles.cancel}>Voltar</Text></Pressable>
            <Text style={styles.modalTitle}>{editing ? 'Editar atividade' : 'Adicionar atividade'}</Text>
            {editing ? <Pressable onPress={() => remove(editing)}><FontAwesome name="trash-o" size={21} color="#fff" /></Pressable> : <View style={{ width: 44 }} />}
          </View>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <FormField label="Título" value={title} onChangeText={setTitle} placeholder="Título da atividade..." returnKeyType="next" />
            <FormField label="Descrição (opcional)" value={description} onChangeText={setDescription} placeholder="Adicione uma descrição detalhada..." multiline />
            <Text style={styles.label}>Disciplina</Text>
            <View style={styles.subjectChoices}>
              {subjects.map((subject) => (
                <Pressable key={subject.id} onPress={() => setSubjectId(subject.id)}
                  style={[styles.subjectChoice, subjectId === subject.id && styles.subjectChoiceSelected]}>
                  <Text numberOfLines={1} style={[styles.subjectChoiceText, subjectId === subject.id && styles.subjectChoiceTextSelected]}>{subject.name}</Text>
                </Pressable>
              ))}
            </View>
            <FormField
              label="Data de entrega"
              value={dueDateInput}
              onChangeText={setDueDateInput}
              placeholder="DD/MM/AAAA"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
            <View style={styles.colorWrap}>
              <Text style={styles.label}>Cor da atividade</Text>
              <ColorOptions value={colorId} onChange={setColorId} />
            </View>
            <PrimaryButton label="Salvar atividade" onPress={() => void save()} loading={saving} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, backgroundColor: '#F5F7FA', gap: 12 },
  summary: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E0E3E6', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', elevation: 1 },
  summaryTitle: { color: '#434750', fontSize: 15 },
  summaryText: { color: '#1A4B8C', fontSize: 16, marginTop: 3 },
  summaryIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#FFDAD6', alignItems: 'center', justifyContent: 'center' },
  list: { gap: 12, paddingBottom: 8 },
  card: { minHeight: 112, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 13, borderWidth: 1, borderColor: '#E0E3E6', overflow: 'hidden', elevation: 1 },
  accent: { width: 7 },
  cardBody: { flex: 1, padding: 14, paddingRight: 58, gap: 5 },
  subjectTag: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  subjectText: { fontWeight: '600', fontSize: 14 },
  taskTitle: { color: '#191C1E', fontSize: 16, fontWeight: '600' },
  completedTitle: { textDecorationLine: 'line-through', color: '#737982' },
  description: { color: '#5D626B', fontSize: 13 },
  date: { color: '#505761', fontSize: 14, marginTop: 3 },
  checkbox: { position: 'absolute', top: 17, right: 16 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 7, paddingBottom: 4 },
  secondaryButton: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#005DB7', fontSize: 15, fontWeight: '600' },
  addButton: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#0061B7', alignItems: 'center', justifyContent: 'center', elevation: 2 },
  modal: { flex: 1, backgroundColor: '#F5F7FA' },
  modalHeader: { minHeight: 58, backgroundColor: '#1A4B8C', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cancel: { color: '#fff', width: 48 },
  form: { padding: 18, paddingBottom: 32 },
  label: { color: '#434750', fontSize: 14, fontWeight: '600', marginBottom: 8 },
  subjectChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  subjectChoice: { maxWidth: '100%', borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff' },
  subjectChoiceSelected: { borderColor: '#1A4B8C', backgroundColor: '#EAF1FB' },
  subjectChoiceText: { color: '#434750', fontSize: 13 },
  subjectChoiceTextSelected: { color: '#1A4B8C', fontWeight: '700' },
  colorWrap: { backgroundColor: '#F0F2F5', borderRadius: 14, padding: 15, marginBottom: 20, gap: 6 },
});
