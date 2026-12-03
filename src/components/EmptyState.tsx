import { StyleSheet, Text, View } from 'react-native';

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 22, gap: 8 },
  title: { color: '#00346D', fontWeight: '700', fontSize: 17, textAlign: 'center' },
  description: { color: '#69717D', fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
