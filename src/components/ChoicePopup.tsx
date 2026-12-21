import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

export function ChoicePopup({ title, onClose, children, keyboardAvoiding = false }: { title?: string; onClose: () => void; children: ReactNode; keyboardAvoiding?: boolean }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView enabled={keyboardAvoiding} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancelar seleção" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View style={styles.popup} accessibilityViewIsModal>
        {title && <View style={styles.heading}>
          <Text style={styles.title}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar seleção" onPress={onClose} style={styles.close}>
            <FontAwesome name="times" size={18} color={palette.muted} />
          </Pressable>
        </View>}
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 20 },
  popup: { width: '100%', maxWidth: 380, maxHeight: '75%', alignSelf: 'center', backgroundColor: palette.menu, borderRadius: 18, padding: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { color: palette.text, fontSize: 18, fontWeight: '700', flex: 1 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1 },
});
