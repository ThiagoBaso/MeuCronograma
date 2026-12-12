import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SUBJECT_COLORS, type ColorId } from '@/types/domain';

export function ColorOptions({ value, onChange }: { value: ColorId; onChange: (id: ColorId) => void }) {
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
            accessibilityState={{ selected: value === color.id }}
            accessibilityLabel={`Cor ${color.id}`}
            onPress={() => onChange(color.id)}
            style={[styles.option, value === color.id && styles.selected]}
          >
            <View style={[styles.dot, { backgroundColor: color.value }]} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#DBDFE4',
    borderRadius: 16,
    backgroundColor: '#F1F3F6',
  },
  label: { color: '#434750', fontSize: 16, fontWeight: '500' },
  scroll: { flex: 1 },
  options: { alignItems: 'center', gap: 8, paddingVertical: 4, paddingRight: 2 },
  option: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  selected: { borderWidth: 2, borderColor: '#00346D' },
  dot: { width: 32, height: 32, borderRadius: 16 },
});
