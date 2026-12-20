import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChoicePopup } from './ChoicePopup';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { userMessage } from '@/features/userMessage';

export function NoteSharePopup({ onClose, onShare }: { onClose: () => void; onShare: (format: 'pdf' | 'package', includeChildren: boolean) => Promise<void> }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const [includeChildren, setIncludeChildren] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeFormat, setActiveFormat] = useState<'pdf' | 'package' | null>(null);
  const [error, setError] = useState('');
  async function share(format: 'pdf' | 'package') {
    if (busy) return;
    setBusy(true); setActiveFormat(format); setError('');
    try { await onShare(format, includeChildren); onClose(); }
    catch (failure) { setError(userMessage(failure, 'Não foi possível preparar a anotação. Confira se as imagens e os anexos estão disponíveis neste aparelho e tente novamente.')); }
    finally { setBusy(false); setActiveFormat(null); }
  }
  return <ChoicePopup title="Compartilhar anotação" onClose={() => { if (!busy) onClose(); }}>
    <Text style={styles.description}>Escolha como enviar uma cópia desta anotação.</Text>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: includeChildren, disabled: busy }} disabled={busy}
      onPress={() => setIncludeChildren((value) => !value)} style={styles.option}>
      <Text style={styles.text}>{includeChildren ? '☑' : '☐'}  Incluir subpáginas</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Enviar como PDF" accessibilityHint="Para leitura em outros aplicativos."
      accessibilityState={{ disabled: busy, busy: busy && activeFormat === 'pdf' }} disabled={busy} onPress={() => void share('pdf')} style={styles.option}>
      <Text style={styles.title}>Enviar como PDF</Text><Text style={styles.description}>Para leitura em outros aplicativos.</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Enviar cópia editável" accessibilityHint="Para importar no MeuCronograma com imagens e arquivos."
      accessibilityState={{ disabled: busy, busy: busy && activeFormat === 'package' }} disabled={busy} onPress={() => void share('package')} style={styles.option}>
      <Text style={styles.title}>Enviar cópia editável</Text><Text style={styles.description}>Para importar no MeuCronograma com imagens e arquivos.</Text>
    </Pressable>
    <Text style={styles.description}>Etiquetas e histórico não são incluídos. Referências a páginas fora da cópia aparecem como texto.</Text>
    {busy && <View style={styles.loading}><ActivityIndicator accessible={false} color={palette.accent} /><Text accessibilityLiveRegion="polite" style={styles.description}>Preparando arquivo…</Text></View>}
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
  </ChoicePopup>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  description: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  option: { paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.border, gap: 4 },
  text: { color: palette.text, fontSize: 15 },
  title: { color: palette.text, fontSize: 15, fontWeight: '600' },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  error: { color: palette.danger, paddingVertical: 12 },
});
