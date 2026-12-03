import { Pressable, StyleSheet, View } from 'react-native';
import { SUBJECT_COLORS, type ColorId } from '@/types/domain';

export function ColorOptions({ value, onChange }: { value: ColorId; onChange: (id: ColorId) => void }) {
  return (
    <View style={styles.row}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  option: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  selected: { borderWidth: 2, borderColor: '#00346D' },
  dot: { width: 30, height: 30, borderRadius: 15 },
});
