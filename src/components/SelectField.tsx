import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChoicePopup } from './ChoicePopup';

export type SelectOption<T extends string> = { value: T; label: string };

export function SelectOptionList<T extends string>({ value, options, onChange, disabled = false }: {
  value: T; options: SelectOption<T>[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  return <View style={styles.list}>
    {options.map((option) => <Pressable key={option.value} accessibilityRole="radio"
      disabled={disabled} accessibilityState={{ selected: value === option.value, disabled }} onPress={() => { if (!disabled) onChange(option.value); }} style={styles.option}>
      <Text style={[styles.optionText, value === option.value && styles.selected]}>{option.label}</Text>
      {value === option.value && <FontAwesome name="check" size={14} color={palette.accent} />}
    </Pressable>)}
  </View>;
}

export function SelectField<T extends string>({ label, value, options, onChange, disabled = false }: {
  label: string; value: T; options: SelectOption<T>[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{ expanded: open && !disabled, disabled }}
      onPress={() => { if (!disabled) { Keyboard.dismiss(); setOpen((current) => !current); } }} style={styles.control}>
      <Text numberOfLines={1} style={styles.value}>{selected?.label ?? 'Selecionar'}</Text>
      <FontAwesome name={open ? 'angle-up' : 'angle-down'} size={19} color={palette.muted} />
    </Pressable>
    {open && !disabled && <ChoicePopup title={label} onClose={() => setOpen(false)}>
      <SelectOptionList value={value} options={options} onChange={(next) => { onChange(next); setOpen(false); }} />
    </ChoicePopup>}
  </View>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  field: { gap: 6, marginBottom: 14 },
  label: { color: palette.text, fontSize: 14, fontWeight: '600' },
  control: { minHeight: 48, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12, backgroundColor: palette.input,
    paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  value: { color: palette.text, fontSize: 15, flex: 1 },
  list: { backgroundColor: palette.surface },
  option: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  optionText: { color: palette.text, fontSize: 14, flex: 1 },
  selected: { color: palette.selectedText, fontWeight: '700' },
});
