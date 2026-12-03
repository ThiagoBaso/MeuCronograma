import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

export function FormField({ label, multiline, style, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        multiline={multiline}
        placeholderTextColor="#858B94"
        style={[styles.input, multiline && styles.multiline, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginBottom: 14 },
  label: { color: '#434750', fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 48, borderWidth: 1, borderColor: '#C3C6D2', borderRadius: 12,
    backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 11, color: '#191C1E', fontSize: 16,
  },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
});
