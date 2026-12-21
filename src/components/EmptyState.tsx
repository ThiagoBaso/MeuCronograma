import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { StyleSheet, Text, View } from 'react-native';

export function EmptyState({ title, description, centered = false }: { title: string; description: string; centered?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.wrap, centered && styles.centered]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 22, gap: 8 },
  centered: { flexGrow: 1, justifyContent: 'center' },
  title: { color: palette.accent, fontWeight: '700', fontSize: 17, textAlign: 'center' },
  description: { color: palette.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
