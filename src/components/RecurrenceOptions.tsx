import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DateField } from './DateField';
import { SelectField } from './SelectField';
import type { MissedPolicy, RecurrenceFrequency } from '@/types/domain';

export type FrequencyChoice = 'none' | RecurrenceFrequency;
export const FREQUENCY_LABELS: Record<FrequencyChoice, string> = {
  none: 'Não repetir', daily: 'Diária', weekly: 'Dias da semana', monthly: 'Mensal',
};

export function RecurrenceOptions({ frequency, weekdays, onWeekdaysChange,
  endDate, onEndDateChange, missedPolicy, onMissedPolicyChange,
}: {
  frequency: FrequencyChoice;
  weekdays: number[]; onWeekdaysChange: (value: number[]) => void;
  endDate: string; onEndDateChange: (value: string) => void;
  missedPolicy: MissedPolicy; onMissedPolicyChange: (value: MissedPolicy) => void;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.section}>
      {frequency === 'weekly' && <View style={styles.choices}>
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((label, day) => (
          <Pressable key={day} accessibilityRole="checkbox" accessibilityState={{ checked: weekdays.includes(day) }}
            accessibilityLabel={label} style={[styles.choice, weekdays.includes(day) && styles.selected]}
            onPress={() => onWeekdaysChange(weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day])}>
            <Text style={[styles.text, weekdays.includes(day) && styles.selectedText]}>{label}</Text>
          </Pressable>
        ))}
      </View>}
      {frequency !== 'none' && <>
        <DateField label="Repetir até (opcional)" value={endDate} onChangeText={onEndDateChange} />
        <SelectField label="Se não concluir até o fim do dia" value={missedPolicy} onChange={onMissedPolicyChange}
          options={[{ value: 'carry', label: 'Manter pendente' }, { value: 'close', label: 'Marcar não concluída' }]} />
      </>}
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  section: { marginBottom: 2 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  choice: { borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: palette.surface },
  selected: { borderColor: palette.control, backgroundColor: palette.selected },
  text: { fontSize: 13, color: palette.text },
  selectedText: { color: palette.selectedText, fontWeight: '700' },
});
