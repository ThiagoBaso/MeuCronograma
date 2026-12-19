import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChoicePopup } from './ChoicePopup';

export type SelectOption<T extends string> = { value: T; label: string };

export function SelectOptionList<T extends string>({ value, options, onChange }: {
  value: T; options: SelectOption<T>[]; onChange: (value: T) => void;
}) {
  return <View style={styles.list}>
    {options.map((option) => <Pressable key={option.value} accessibilityRole="radio"
      accessibilityState={{ selected: value === option.value }} onPress={() => onChange(option.value)} style={styles.option}>
      <Text style={[styles.optionText, value === option.value && styles.selected]}>{option.label}</Text>
      {value === option.value && <FontAwesome name="check" size={14} color="#1A4B8C" />}
    </Pressable>)}
  </View>;
}

export function SelectField<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: SelectOption<T>[]; onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      onPress={() => { Keyboard.dismiss(); setOpen((current) => !current); }} style={styles.control}>
      <Text numberOfLines={1} style={styles.value}>{selected?.label ?? 'Selecionar'}</Text>
      <FontAwesome name={open ? 'angle-up' : 'angle-down'} size={19} color="#69717D" />
    </Pressable>
    {open && <ChoicePopup title={label} onClose={() => setOpen(false)}>
      <SelectOptionList value={value} options={options} onChange={(next) => { onChange(next); setOpen(false); }} />
    </ChoicePopup>}
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 6, marginBottom: 14 },
  label: { color: '#434750', fontSize: 14, fontWeight: '600' },
  control: { minHeight: 48, borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 12, backgroundColor: '#fff',
    paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  value: { color: '#191C1E', fontSize: 15, flex: 1 },
  list: { backgroundColor: '#fff' },
  option: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  optionText: { color: '#434750', fontSize: 14, flex: 1 },
  selected: { color: '#1A4B8C', fontWeight: '700' },
});
