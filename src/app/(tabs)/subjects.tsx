import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { ColorOptions } from '@/components/ColorOptions';
import { EmptyState } from '@/components/EmptyState';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useSQLiteContext } from 'expo-sqlite';
import { deleteScheduleSlot, deleteSubject, listSubjects, saveScheduleSlot, saveSubject } from '@/data/repositories';
import { SUBJECT_COLORS, type ColorId, type SubjectWithSchedule } from '@/types/domain';
import { useAuth } from '@/features/auth/AuthProvider';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
type SlotDraft = { id?: string; weekday: number; startTime: string; endTime: string; room: string };

export default function SubjectsScreen() {
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const [subjects, setSubjects] = useState<SubjectWithSchedule[]>([]);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<SubjectWithSchedule | null>(null);
  const [name, setName] = useState('');
  const [teacher, setTeacher] = useState('');
  const [colorId, setColorId] = useState<ColorId>('blue');
  const [slots, setSlots] = useState<SlotDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (isReady && ownerId) setSubjects(await listSubjects(db, ownerId));
  }, [db, isReady, ownerId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  function openForm(subject?: SubjectWithSchedule) {
    setEditing(subject ?? null);
    setName(subject?.name ?? '');
    setTeacher(subject?.teacher ?? '');
    setColorId(subject?.colorId ?? 'blue');
    setSlots(subject?.schedule.map((slot) => ({
      id: slot.id, weekday: slot.weekday, startTime: slot.startTime, endTime: slot.endTime, room: slot.room ?? '',
    })) ?? []);
    setVisible(true);
  }

  async function save() {
    if (!ownerId) return;
    if (!name.trim()) { Alert.alert('Falta o nome', 'Informe o nome da disciplina.'); return; }
    const invalidTime = slots.some((slot) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.startTime >= slot.endTime);
    if (invalidTime) { Alert.alert('Horário inválido', 'Use horários HH:MM e confira início e fim.'); return; }

    setSaving(true);
    try {
      const subjectId = await saveSubject(db, ownerId, {
        id: editing?.id, name, teacher, colorId,
      });
      const keptIds = new Set(slots.flatMap((slot) => slot.id ? [slot.id] : []));
      for (const slot of slots) {
        await saveScheduleSlot(db, ownerId, { ...slot, subjectId });
      }
      if (editing) {
        for (const old of editing.schedule) {
          if (!keptIds.has(old.id)) await deleteScheduleSlot(db, ownerId, old.id);
        }
      }
      setVisible(false);
      await reload();
      void syncNow();
    } catch (error) {
      Alert.alert('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  function remove(subject: SubjectWithSchedule) {
    Alert.alert('Excluir disciplina?', 'Os horários e as atividades vinculadas também serão excluídos.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        void deleteSubject(db, ownerId, subject.id).then(reload).then(syncNow).catch((error) =>
          Alert.alert('Não foi possível excluir', error instanceof Error ? error.message : 'Tente novamente.'),
        );
        setVisible(false);
      } },
    ]);
  }

  function patchSlot(index: number, patch: Partial<SlotDraft>) {
    setSlots((current) => current.map((slot, itemIndex) => itemIndex === index ? { ...slot, ...patch } : slot));
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sectionHeader}>
          <Text style={styles.heading}>Minhas disciplinas</Text>
          <Text style={styles.count}>{subjects.length}</Text>
        </View>
        {subjects.length === 0 ? (
          <EmptyState title="Sua rotina começa aqui" description="Cadastre uma disciplina e adicione os horários das aulas." />
        ) : subjects.map((subject) => {
          const color = SUBJECT_COLORS.find((item) => item.id === subject.colorId)?.value ?? '#1A4B8C';
          return (
            <Pressable key={subject.id} onPress={() => openForm(subject)} style={styles.card}>
              <View style={[styles.accent, { backgroundColor: color }]} />
              <View style={styles.cardBody}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.subjectName}>{subject.name}</Text>
                    {subject.teacher ? <Text style={styles.teacher}>Prof. {subject.teacher}</Text> : null}
                  </View>
                  <FontAwesome name="pencil" size={17} color="#0061B7" />
                </View>
                <View style={styles.pills}>
                  {subject.schedule.map((slot) => (
                    <Text key={slot.id} style={styles.pill}>{WEEKDAYS[slot.weekday]} • {slot.startTime}</Text>
                  ))}
                  {subject.schedule.length === 0 ? <Text style={styles.noSchedule}>Sem horários cadastrados</Text> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" disabled={!isReady} onPress={() => openForm()} style={[styles.addButton, !isReady && { opacity: 0.55 }]}>
          <FontAwesome name="plus" size={20} color="#fff" />
        </Pressable>
      </ScrollView>

      <Modal visible={visible} animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setVisible(false)}><Text style={styles.cancel}>Cancelar</Text></Pressable>
            <Text style={styles.modalTitle}>{editing ? 'Editar disciplina' : 'Adicionar disciplina'}</Text>
            {editing ? <Pressable onPress={() => remove(editing)}><FontAwesome name="trash-o" size={21} color="#BA1A1A" /></Pressable> : <View style={{ width: 50 }} />}
          </View>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <FormField label="Nome da disciplina" value={name} onChangeText={setName} placeholder="Ex.: Engenharia de Software" />
            <FormField label="Professor (opcional)" value={teacher} onChangeText={setTeacher} placeholder="Nome do professor" />
            <Text style={styles.label}>Cor da disciplina</Text>
            <ColorOptions value={colorId} onChange={setColorId} />
            <View style={styles.scheduleTitle}>
              <Text style={styles.heading}>Horários</Text>
              <Pressable style={styles.addTime} onPress={() => setSlots((current) => [...current, {
                weekday: 1, startTime: '19:00', endTime: '20:00', room: '',
              }])}>
                <FontAwesome name="plus" size={14} color="#005DB7" />
                <Text style={styles.link}>Adicionar</Text>
              </Pressable>
            </View>
            {slots.map((slot, index) => (
              <View key={slot.id ?? `new-${index}`} style={styles.slotCard}>
                <View style={styles.weekdays}>
                  {WEEKDAYS.map((day, weekday) => (
                    <Pressable key={day} onPress={() => patchSlot(index, { weekday })}
                      style={[styles.dayButton, slot.weekday === weekday && styles.dayButtonSelected]}>
                      <Text style={[styles.dayText, slot.weekday === weekday && styles.dayTextSelected]}>{day}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.timeFields}>
                  <TextInput accessibilityLabel="Início" value={slot.startTime} onChangeText={(startTime) => patchSlot(index, { startTime })} style={styles.smallInput} placeholder="19:00" keyboardType="numbers-and-punctuation" />
                  <Text style={styles.dash}>–</Text>
                  <TextInput accessibilityLabel="Fim" value={slot.endTime} onChangeText={(endTime) => patchSlot(index, { endTime })} style={styles.smallInput} placeholder="20:00" keyboardType="numbers-and-punctuation" />
                  <TextInput accessibilityLabel="Sala" value={slot.room} onChangeText={(room) => patchSlot(index, { room })} style={[styles.smallInput, styles.roomInput]} placeholder="Sala" />
                  <Pressable accessibilityLabel="Remover horário" onPress={() => setSlots((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                    <FontAwesome name="times-circle" size={19} color="#BA1A1A" />
                  </Pressable>
                </View>
              </View>
            ))}
            <PrimaryButton label="Salvar disciplina" onPress={() => void save()} loading={saving} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F7FA' },
  content: { padding: 16, paddingBottom: 28, gap: 13 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 3 },
  heading: { color: '#191C1E', fontSize: 20, fontWeight: '700' },
  count: { color: '#fff', backgroundColor: '#0061B7', overflow: 'hidden', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 3, fontWeight: '700' },
  card: { minHeight: 108, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', elevation: 2 },
  accent: { width: 7 },
  cardBody: { flex: 1, padding: 16, gap: 13 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  subjectName: { color: '#191C1E', fontSize: 17, fontWeight: '700' },
  teacher: { color: '#5D626B', marginTop: 3 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { color: '#505761', backgroundColor: '#F0F2F5', borderRadius: 18, paddingHorizontal: 10, paddingVertical: 5, fontSize: 12 },
  noSchedule: { color: '#7A8089', fontSize: 12 },
  addButton: { alignSelf: 'flex-end', width: 54, height: 54, borderRadius: 16, backgroundColor: '#0061B7', alignItems: 'center', justifyContent: 'center', elevation: 3, marginTop: 4 },
  modal: { flex: 1, backgroundColor: '#F5F7FA' },
  modalHeader: { minHeight: 58, backgroundColor: '#1A4B8C', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cancel: { color: '#fff', width: 58 },
  form: { padding: 18, gap: 13 },
  label: { color: '#434750', fontSize: 14, fontWeight: '600' },
  scheduleTitle: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addTime: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 },
  link: { color: '#005DB7', fontWeight: '600' },
  slotCard: { backgroundColor: '#fff', borderRadius: 14, padding: 12, gap: 12, borderWidth: 1, borderColor: '#E0E3E6' },
  weekdays: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  dayButton: { minWidth: 37, paddingVertical: 8, paddingHorizontal: 5, alignItems: 'center', borderRadius: 20, backgroundColor: '#F0F2F5' },
  dayButtonSelected: { backgroundColor: '#1A4B8C' },
  dayText: { fontSize: 11, color: '#505761', fontWeight: '600' },
  dayTextSelected: { color: '#fff' },
  timeFields: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallInput: { minWidth: 65, height: 40, borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 8, backgroundColor: '#fff', paddingHorizontal: 8, color: '#191C1E', textAlign: 'center' },
  roomInput: { flex: 1, minWidth: 0 },
  dash: { color: '#5D626B' },
});
