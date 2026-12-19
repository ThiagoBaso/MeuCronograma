import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

export function FormField({ label, multiline, style, ...props }: TextInputProps & { label: string }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        multiline={multiline}
        placeholderTextColor={palette.placeholder}
        style={[styles.input, multiline && styles.multiline, style]}
      />
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  wrap: { gap: 6, marginBottom: 14 },
  label: { color: palette.text, fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 48, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12,
    backgroundColor: palette.input, paddingHorizontal: 14, paddingVertical: 11, color: palette.text, fontSize: 16,
  },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
});
