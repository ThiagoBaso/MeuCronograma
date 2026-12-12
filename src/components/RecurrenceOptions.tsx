import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FormField } from './FormField';
import type { MissedPolicy, RecurrenceFrequency } from '@/types/domain';

export type FrequencyChoice = 'none' | RecurrenceFrequency;
export const FREQUENCY_LABELS: Record<FrequencyChoice, string> = {
  none: 'Não repetir', daily: 'Diária', weekly: 'Dias da semana', monthly: 'Mensal',
};

export function RecurrenceOptions({ frequency, onFrequencyChange, weekdays, onWeekdaysChange,
  endDate, onEndDateChange, missedPolicy, onMissedPolicyChange, allowNone = true,
}: {
  frequency: FrequencyChoice; onFrequencyChange: (value: FrequencyChoice) => void;
  weekdays: number[]; onWeekdaysChange: (value: number[]) => void;
  endDate: string; onEndDateChange: (value: string) => void;
  missedPolicy: MissedPolicy; onMissedPolicyChange: (value: MissedPolicy) => void; allowNone?: boolean;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.label}>Repetição</Text>
      <View style={styles.choices}>
        {(Object.keys(FREQUENCY_LABELS) as FrequencyChoice[]).filter((value) => allowNone || value !== 'none').map((value) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: frequency === value }}
            onPress={() => onFrequencyChange(value)} style={[styles.choice, frequency === value && styles.selected]}>
            <Text style={[styles.text, frequency === value && styles.selectedText]}>{FREQUENCY_LABELS[value]}</Text>
          </Pressable>
        ))}
      </View>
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
        <FormField label="Repetir até (opcional)" value={endDate} onChangeText={onEndDateChange}
          placeholder="DD/MM/AAAA" maxLength={10} keyboardType="numbers-and-punctuation" />
        <Text style={styles.label}>Se não concluir até o fim do dia</Text>
        <View style={styles.choices}>
          {(['carry', 'close'] as const).map((policy) => (
            <Pressable key={policy} accessibilityRole="radio" accessibilityState={{ selected: missedPolicy === policy }}
              onPress={() => onMissedPolicyChange(policy)} style={[styles.choice, missedPolicy === policy && styles.selected]}>
              <Text style={[styles.text, missedPolicy === policy && styles.selectedText]}>
                {policy === 'carry' ? 'Manter pendente' : 'Marcar não concluída'}
              </Text>
            </Pressable>
          ))}
        </View>
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, marginBottom: 18 },
  label: { color: '#434750', fontSize: 14, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  choice: { borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#fff' },
  selected: { borderColor: '#1A4B8C', backgroundColor: '#EAF1FB' },
  text: { fontSize: 13, color: '#434750' },
  selectedText: { color: '#1A4B8C', fontWeight: '700' },
});
