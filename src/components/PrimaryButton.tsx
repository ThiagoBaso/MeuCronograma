import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

export function PrimaryButton({
  label, onPress, disabled = false, loading = false,
}: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, (pressed || disabled || loading) && styles.dim]}
    >
      {loading ? <ActivityIndicator accessible={false} color={palette.onPrimary} /> : <Text style={styles.text}>{label}</Text>}
    </Pressable>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  dim: { opacity: 0.65 },
  text: { color: palette.onPrimary, fontSize: 16, fontWeight: '700' },
});
