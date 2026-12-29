import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { ColorOptions } from './ColorOptions';
import { FormField } from './FormField';
import { PrimaryButton } from './PrimaryButton';
import { saveSubjectWithSchedule, setSubjectArchived } from '@/data/repositories';
import { formatTimeInput } from '@/data/timeInput';
import { useAuth } from '@/features/auth/AuthProvider';
import { displayColor, type ColorId, type SubjectKind, type SubjectWithSchedule } from '@/types/domain';
import { addThemeColorChoice } from '@/data/customThemes';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
type SlotDraft = { weekdays: number[]; ids: Partial<Record<number, string>>; startTime: string; endTime: string; room: string };

function scheduleDraft(subject?: SubjectWithSchedule): SlotDraft[] {
  const drafts: SlotDraft[] = [];
  for (const slot of subject?.schedule ?? []) {
    const room = slot.room ?? '';
    const draft = drafts.find((item) => item.startTime === slot.startTime && item.endTime === slot.endTime
      && item.room === room && !item.weekdays.includes(slot.weekday));
    if (draft) {
      draft.weekdays.push(slot.weekday);
      draft.ids[slot.weekday] = slot.id;
    } else {
      drafts.push({ weekdays: [slot.weekday], ids: { [slot.weekday]: slot.id }, startTime: slot.startTime, endTime: slot.endTime, room });
    }
  }
  return drafts;
}

type SubjectEditorProps = {
  subject?: SubjectWithSchedule; onClose: () => void; onSaved: () => Promise<void> | void;
};

export function SubjectEditor(props: SubjectEditorProps) {
  const { ownerId, isReady } = useAuth();
  return <SubjectEditorForm key={JSON.stringify([ownerId, isReady, props.subject?.id])} {...props} />;
}

function SubjectEditorForm({ subject, onClose, onSaved }: SubjectEditorProps) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { ownerId, syncNow } = useAuth();
  // The parent mounts a fresh editor for each opening. Incoming sync refreshes
  // must not reset the fields while the person is typing.
  const [editing] = useState(subject);
  const [name, setName] = useState(subject?.name ?? '');
  const [teacher, setTeacher] = useState(subject?.teacher ?? '');
  const [kind, setKind] = useState<SubjectKind>(subject?.kind ?? 'academic');
  const [colorId, setColorId] = useState<ColorId>(subject?.colorId ?? 'blue');
  const [colorOpen, setColorOpen] = useState(false);
  const [slots, setSlots] = useState(() => scheduleDraft(subject));
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function save() {
    if (!ownerId || !active.current || savingRef.current) return;
    if (!name.trim()) { Alert.alert('Falta o nome', 'Informe o nome da disciplina.'); return; }
    if (slots.some((slot) => slot.weekdays.length === 0)) { Alert.alert('Falta o dia', 'Selecione pelo menos um dia para cada horário.'); return; }
    const invalidTime = slots.some((slot) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.startTime >= slot.endTime);
    if (invalidTime) { Alert.alert('Horário inválido', 'Use horários HH:MM e confira início e fim.'); return; }

    savingRef.current = true; setSaving(true);
    try {
      const schedule = slots.flatMap(({ weekdays, ids, startTime, endTime, room }) =>
        weekdays.map((weekday) => ({ id: ids[weekday], weekday, startTime, endTime, room })));
      const keptIds = new Set(schedule.flatMap((slot) => slot.id ? [slot.id] : []));
      const removedIds = editing?.schedule.filter((slot) => !keptIds.has(slot.id)).map((slot) => slot.id) ?? [];
      await saveSubjectWithSchedule(db, ownerId, {
        id: editing?.id, name, teacher, colorId, kind,
      }, schedule, removedIds);
      if (!active.current) return;
      if (!editing || editing.colorId !== colorId) {
        void addThemeColorChoice(db, ownerId, displayColor(colorId, palette.primary)).catch(() => undefined);
      }
      void syncNow().catch(() => undefined);
      onClose();
      try { await onSaved(); }
      catch { if (active.current) Alert.alert('Disciplina salva', 'A disciplina foi salva, mas não foi possível atualizar a lista. Abra a tela novamente para conferir.'); }
    } catch (error) {
      if (active.current) Alert.alert('Não foi possível salvar', userMessage(error, 'Tente novamente.'));
    } finally {
      savingRef.current = false;
      if (active.current) setSaving(false);
    }
  }

  function changeArchive(subject: SubjectWithSchedule) {
    if (!active.current || savingRef.current) return;
    const archived = !subject.archivedAt;
    Alert.alert(archived ? 'Arquivar disciplina?' : 'Restaurar disciplina?',
      archived ? 'A disciplina e seus horários saem da rotina ativa. As atividades pendentes e o histórico serão mantidos.'
        : 'A disciplina volta à lista ativa e seus horários voltam a aparecer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: archived ? 'Arquivar' : 'Restaurar', onPress: () => {
        if (!active.current || savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        void setSubjectArchived(db, ownerId, subject.id, archived).then(async () => {
          if (!active.current) return;
          void syncNow().catch(() => undefined);
          onClose();
          try { await onSaved(); }
          catch { if (active.current) Alert.alert(archived ? 'Disciplina arquivada' : 'Disciplina restaurada', 'A alteração foi salva, mas não foi possível atualizar a tela. Abra-a novamente para conferir.'); }
        }).catch((error) => {
          if (active.current) Alert.alert('Não foi possível atualizar', userMessage(error, 'Tente novamente.'));
        }).finally(() => { savingRef.current = false; if (active.current) setSaving(false); });
      } },
    ]);
  }

  function patchSlot(index: number, patch: Partial<SlotDraft>) {
    if (savingRef.current) return;
    setSlots((current) => current.map((slot, itemIndex) => itemIndex === index ? { ...slot, ...patch } : slot));
  }

  function toggleDay(index: number, weekday: number) {
    if (savingRef.current) return;
    setSlots((current) => current.map((slot, itemIndex) => {
      if (itemIndex !== index) return slot;
      const weekdays = slot.weekdays.includes(weekday)
        ? slot.weekdays.filter((day) => day !== weekday)
        : [...slot.weekdays, weekday];
      return { ...slot, weekdays };
    }));
  }

  return (
      <Modal visible animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}>
        <View style={styles.modal}>
          <SafeAreaView edges={['top', 'left', 'right']} style={styles.headerSafe}>
            <View style={styles.modalHeader}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={[styles.headerAction, styles.cancelAction]}>
                <Text numberOfLines={1} style={styles.cancel}>Cancelar</Text>
              </Pressable>
              <Text accessibilityRole="header" style={styles.modalTitle}>{editing ? 'Editar disciplina' : 'Adicionar disciplina'}</Text>
              {editing ? <Pressable accessibilityRole="button" disabled={saving} accessibilityLabel={editing.archivedAt ? 'Restaurar disciplina' : 'Arquivar disciplina'}
                onPress={() => changeArchive(editing)} style={[styles.headerAction, styles.archiveAction]}>
                <FontAwesome name={editing.archivedAt ? 'undo' : 'archive'} size={21} color={palette.onChrome} />
              </Pressable> : <View style={styles.headerAction} />}
            </View>
          </SafeAreaView>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <View style={styles.kindSelector}>
              {(['academic', 'everyday'] as const).map((option) => (
                <Pressable key={option} disabled={saving} accessibilityRole="radio" accessibilityState={{ selected: kind === option, disabled: saving }}
                  onPress={() => { if (!savingRef.current) setKind(option); }} style={[styles.kindOption, kind === option && styles.kindSelected]}>
                  <Text style={[styles.kindText, kind === option && styles.kindTextSelected]}>{option === 'academic' ? 'Matéria' : 'Cotidiano'}</Text>
                </Pressable>
              ))}
            </View>
            <FormField label="Nome da disciplina" value={name} editable={!saving} onChangeText={(value) => { if (!savingRef.current) setName(value); }} placeholder={kind === 'academic' ? 'Ex.: Engenharia de Software' : 'Ex.: Alimentação, Exercícios, Trabalho'} />
            {kind === 'academic' && <FormField label="Professor (opcional)" value={teacher} editable={!saving} onChangeText={(value) => { if (!savingRef.current) setTeacher(value); }} placeholder="Nome do professor" />}
            <View style={styles.colorField}>
              <Text style={styles.label}>Cor</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Escolher cor da disciplina" disabled={saving}
                accessibilityState={{ disabled: saving, expanded: colorOpen }} style={styles.colorControl} onPress={() => setColorOpen(true)}>
                <View style={[styles.colorDot, { backgroundColor: displayColor(colorId, palette.primary) }]} />
                <FontAwesome name="angle-down" size={16} color={palette.muted} />
              </Pressable>
            </View>
            {colorOpen && !saving && <ColorOptions title="Cor da disciplina" value={colorId} onClose={() => setColorOpen(false)}
              onChange={(value) => { setColorId(value); setColorOpen(false); }} />}
            <View style={styles.scheduleTitle}>
              <Text style={styles.heading}>Horários</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Adicionar horário" disabled={saving} style={styles.addTime} onPress={() => { if (!savingRef.current) setSlots((current) => [...current, {
                weekdays: [], ids: {}, startTime: '', endTime: '', room: '',
              }]); }}>
                <FontAwesome name="plus" size={14} color={palette.secondary} />
                <Text style={styles.link}>Adicionar</Text>
              </Pressable>
            </View>
            {slots.map((slot, index) => (
              <View key={Object.values(slot.ids)[0] ?? `new-${index}`} style={styles.slotCard}>
                <View style={styles.weekdays}>
                  {WEEKDAYS.map((day, weekday) => (
                    <Pressable key={day} accessibilityRole="checkbox" accessibilityState={{ checked: slot.weekdays.includes(weekday), disabled: saving }}
                      disabled={saving} onPress={() => toggleDay(index, weekday)}
                      style={[styles.dayButton, slot.weekdays.includes(weekday) && styles.dayButtonSelected]}>
                      <Text style={[styles.dayText, slot.weekdays.includes(weekday) && styles.dayTextSelected]}>{day}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.timeFields}>
                  <TextInput accessibilityLabel="Início" editable={!saving} value={slot.startTime} onChangeText={(startTime) => patchSlot(index, { startTime: formatTimeInput(startTime) })} style={styles.smallInput} placeholder="19:00" keyboardType="number-pad" maxLength={5} />
                  <Text style={styles.dash}>–</Text>
                  <TextInput accessibilityLabel="Fim" editable={!saving} value={slot.endTime} onChangeText={(endTime) => patchSlot(index, { endTime: formatTimeInput(endTime) })} style={styles.smallInput} placeholder="20:00" keyboardType="number-pad" maxLength={5} />
                  <TextInput accessibilityLabel="Sala" editable={!saving} value={slot.room} onChangeText={(room) => patchSlot(index, { room })} style={[styles.smallInput, styles.roomInput]} placeholder="Sala" />
                  <Pressable disabled={saving} accessibilityLabel="Remover horário" onPress={() => { if (!savingRef.current) setSlots((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}>
                    <FontAwesome name="times-circle" size={19} color={palette.danger} />
                  </Pressable>
                </View>
              </View>
            ))}
            <PrimaryButton label="Salvar disciplina" onPress={() => void save()} loading={saving} />
          </ScrollView>
        </View>
      </Modal>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  heading: { color: palette.text, fontSize: 20, fontWeight: '700' },
  modal: { flex: 1, backgroundColor: palette.background },
  headerSafe: { backgroundColor: palette.chrome },
  modalHeader: { minHeight: 58, paddingHorizontal: 16, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalTitle: { flex: 1, minWidth: 0, textAlign: 'center', color: palette.onChrome, fontSize: 17, fontWeight: '700' },
  headerAction: { minWidth: 64, flexShrink: 0, minHeight: 44, justifyContent: 'center' },
  cancelAction: { alignItems: 'flex-start' },
  archiveAction: { alignItems: 'flex-end' },
  cancel: { color: palette.onChrome },
  form: { padding: 18, gap: 13 },
  label: { color: palette.text, fontSize: 14, fontWeight: '600' },
  colorField: { alignSelf: 'flex-start', minWidth: 96, gap: 6 },
  colorControl: { minHeight: 48, paddingHorizontal: 9, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12,
    backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  colorDot: { width: 26, height: 26, borderRadius: 13 },
  kindSelector: { flexDirection: 'row', borderRadius: 12, padding: 4, backgroundColor: palette.raised, gap: 4 },
  kindOption: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 9 },
  kindSelected: { backgroundColor: palette.primary },
  kindText: { color: palette.text, fontWeight: '600', fontSize: 14 },
  kindTextSelected: { color: palette.onPrimary },
  scheduleTitle: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addTime: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 },
  link: { color: palette.link, fontWeight: '600' },
  slotCard: { backgroundColor: palette.card, borderRadius: 14, padding: 12, gap: 12, borderWidth: 1, borderColor: palette.border },
  weekdays: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  dayButton: { minWidth: 37, paddingVertical: 8, paddingHorizontal: 5, alignItems: 'center', borderRadius: 20, backgroundColor: palette.raised },
  dayButtonSelected: { backgroundColor: palette.primary },
  dayText: { fontSize: 11, color: palette.muted, fontWeight: '600' },
  dayTextSelected: { color: palette.onPrimary },
  timeFields: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallInput: { minWidth: 65, height: 40, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 8, backgroundColor: palette.input, paddingHorizontal: 8, color: palette.text, textAlign: 'center' },
  roomInput: { flex: 1, minWidth: 0 },
  dash: { color: palette.muted },
});
