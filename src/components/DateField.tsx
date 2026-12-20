import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useState } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { parseDateInput, toDateInput } from '@/data/time';

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function dateFromInput(value: string): Date | null {
  const parsed = parseDateInput(value);
  if (!parsed) return null;
  const [year, month, day] = parsed.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function DateField({ label, value, onChangeText, disabled = false }: { label: string; value: string; onChangeText: (value: string) => void; disabled?: boolean }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1, 12).getDay();
  const days = new Date(year, monthIndex + 1, 0, 12).getDate();
  const selected = dateFromInput(value);
  const today = new Date();

  function openCalendar() {
    if (disabled) return;
    Keyboard.dismiss();
    setMonth(dateFromInput(value) ?? new Date());
    setVisible(true);
  }

  return <View style={styles.wrap}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.inputRow}>
      <TextInput accessibilityLabel={label} editable={!disabled} value={value} onChangeText={(next) => { if (!disabled) onChangeText(next); }} placeholder="DD/MM/AAAA"
        placeholderTextColor={palette.placeholder} keyboardType="numbers-and-punctuation" maxLength={10} style={styles.input} />
      <Pressable accessibilityRole="button" disabled={disabled} accessibilityLabel={`Abrir calendário: ${label}`} onPress={openCalendar} style={styles.calendarButton}>
        <FontAwesome name="calendar-o" size={18} color={palette.accent} />
      </Pressable>
    </View>
    <Modal visible={visible && !disabled} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar calendário" onPress={() => setVisible(false)} />
        <View style={styles.calendar} accessibilityViewIsModal>
          <View style={styles.heading}>
            <Text style={styles.headingTitle}>Selecionar data</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar calendário" onPress={() => setVisible(false)} style={styles.close}>
              <FontAwesome name="times" size={18} color={palette.muted} />
            </Pressable>
          </View>
          <View style={styles.monthRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" style={styles.arrow}
              onPress={() => setMonth(new Date(year, monthIndex - 1, 1, 12))}>
              <FontAwesome name="angle-left" size={22} color={palette.accent} />
            </Pressable>
            <Text style={styles.monthTitle}>{MONTHS[monthIndex]} {year}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" style={styles.arrow}
              onPress={() => setMonth(new Date(year, monthIndex + 1, 1, 12))}>
              <FontAwesome name="angle-right" size={22} color={palette.accent} />
            </Pressable>
          </View>
          <View style={styles.grid}>
            {WEEKDAYS.map((day, index) => <View key={`weekday:${index}`} style={styles.weekdayCell}><Text style={styles.weekday}>{day}</Text></View>)}
            {Array.from({ length: firstWeekday }, (_, index) => <View key={`blank:${index}`} style={styles.dayCell} />)}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1;
              const isSelected = selected?.getFullYear() === year && selected.getMonth() === monthIndex && selected.getDate() === day;
              const isToday = today.getFullYear() === year && today.getMonth() === monthIndex && today.getDate() === day;
              return <View key={day} style={styles.dayCell}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${day} de ${MONTHS[monthIndex]} de ${year}`}
                  accessibilityState={{ selected: isSelected }} style={[styles.day, isSelected && styles.daySelected, isToday && !isSelected && styles.dayToday]}
                  onPress={() => { onChangeText(toDateInput(new Date(year, monthIndex, day, 12))); setVisible(false); }}>
                  <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>{day}</Text>
                </Pressable>
              </View>;
            })}
          </View>
          <Pressable accessibilityRole="button" onPress={() => { onChangeText(toDateInput(new Date())); setVisible(false); }} style={styles.todayButton}>
            <Text style={styles.todayText}>Hoje</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  </View>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  wrap: { gap: 6, marginBottom: 14 },
  label: { color: palette.text, fontSize: 14, fontWeight: '600' },
  inputRow: { minHeight: 48, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12, backgroundColor: palette.input, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, color: palette.text, fontSize: 16, paddingLeft: 12, paddingVertical: 11 },
  calendarButton: { width: 42, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 },
  calendar: { width: '100%', maxWidth: 380, alignSelf: 'center', backgroundColor: palette.menu, borderRadius: 18, padding: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headingTitle: { color: palette.text, fontSize: 18, fontWeight: '700' },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { color: palette.accent, fontSize: 16, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekdayCell: { width: '14.2857%', height: 34, alignItems: 'center', justifyContent: 'center' },
  weekday: { color: palette.muted, fontSize: 12, fontWeight: '600' },
  dayCell: { width: '14.2857%', height: 42, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: palette.primary },
  dayToday: { borderWidth: 1, borderColor: palette.control },
  dayText: { color: palette.text, fontSize: 14 },
  dayTextSelected: { color: palette.onPrimary, fontWeight: '700' },
  todayButton: { alignSelf: 'flex-end', paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  todayText: { color: palette.secondary, fontWeight: '600', fontSize: 14 },
});
