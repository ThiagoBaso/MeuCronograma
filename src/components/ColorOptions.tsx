import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SUBJECT_COLORS, type ColorId } from '@/types/domain';

export function ColorOptions({ value, onChange, disabled = false }: { value: ColorId; onChange: (id: ColorId) => void; disabled?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Tema</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.options}
        style={styles.scroll}
      >
        {SUBJECT_COLORS.map((color) => (
          <Pressable
            key={color.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === color.id, disabled }}
            disabled={disabled}
            accessibilityLabel={`Cor ${color.id}`}
            onPress={() => { if (!disabled) onChange(color.id); }}
            style={[styles.option, value === color.id && styles.selected]}
          >
            <View style={[styles.dot, { backgroundColor: color.value }]} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  container: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: palette.raised,
  },
  label: { color: palette.text, fontSize: 16, fontWeight: '500' },
  scroll: { flex: 1 },
  options: { alignItems: 'center', gap: 8, paddingVertical: 4, paddingRight: 2 },
  option: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  selected: { borderWidth: 2, borderColor: palette.control },
  dot: { width: 32, height: 32, borderRadius: 16 },
});
