import { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { ChoicePopup } from '@/components/ChoicePopup';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';

type HSV = { h: number; s: number; v: number };
const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const normalizedHex = (value: string) => /^[0-9a-f]{6}$/i.test(value) ? `#${value}` : value;

function toHsv(hex: string): HSV {
  const rgb = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = rgb;
  const max = Math.max(...rgb);
  const min = Math.min(...rgb);
  const delta = max - min;
  let h = 0;
  if (delta) {
    if (max === r) h = ((g - b) / delta + 6) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  return { h: h / 6, s: max ? delta / max : 0, v: max };
}

function toHex({ h, s, v }: HSV): string {
  const sector = (h * 6) % 6;
  const chroma = v * s;
  const x = chroma * (1 - Math.abs(sector % 2 - 1));
  const m = v - chroma;
  const rgb = sector < 1 ? [chroma, x, 0] : sector < 2 ? [x, chroma, 0]
    : sector < 3 ? [0, chroma, x] : sector < 4 ? [0, x, chroma]
      : sector < 5 ? [x, 0, chroma] : [chroma, 0, x];
  return '#' + rgb.map((value) => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function ThemeColorPicker({ label, initialColor, onApply, onClose }: {
  label: string; initialColor: string; onApply: (value: string) => void; onClose: () => void;
}) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const initial = normalizedHex(initialColor);
  const [hex, setHex] = useState(HEX.test(initial) ? initial.toUpperCase() : '#000000');
  const [hsv, setHsv] = useState(() => toHsv(HEX.test(initial) ? initial : '#000000'));
  const [area, setArea] = useState({ width: 1, height: 1 });
  const [hueWidth, setHueWidth] = useState(1);

  function selectColor(next: HSV) {
    setHsv(next);
    setHex(toHex(next));
  }

  function selectArea(event: GestureResponderEvent) {
    selectColor({ ...hsv, s: clamp(event.nativeEvent.locationX / area.width),
      v: 1 - clamp(event.nativeEvent.locationY / area.height) });
  }

  function selectHue(event: GestureResponderEvent) {
    selectColor({ ...hsv, h: clamp(event.nativeEvent.locationX / hueWidth) });
  }

  const pureHue = toHex({ h: hsv.h, s: 1, v: 1 });
  return <ChoicePopup title={label} onClose={onClose}>
    <View style={styles.area} onLayout={(event) => setArea(event.nativeEvent.layout)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderGrant={selectArea} onResponderMove={selectArea} accessibilityLabel="Área de saturação e brilho">
      <LinearGradient pointerEvents="none" colors={['#FFFFFF', pureHue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={['transparent', '#000000']} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[styles.handle, { left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }]} />
    </View>
    <Text style={styles.label}>Matiz</Text>
    <View style={styles.hue} onLayout={(event) => setHueWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderGrant={selectHue} onResponderMove={selectHue} accessibilityLabel="Faixa de matiz">
      <LinearGradient pointerEvents="none" colors={['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.hueGradient} />
      <View pointerEvents="none" style={[styles.hueHandle, { left: `${hsv.h * 100}%`, backgroundColor: pureHue }]} />
    </View>
    <View style={styles.hexRow}>
      <View style={[styles.sample, { backgroundColor: HEX.test(normalizedHex(hex)) ? normalizedHex(hex) : palette.surface }]} />
      <View style={styles.hexField}>
        <Text style={styles.label}>Código hexadecimal</Text>
        <TextInput accessibilityLabel="Código hexadecimal" autoCapitalize="characters" autoCorrect={false}
          value={hex} maxLength={7} style={styles.input} onChangeText={(value) => {
            setHex(value);
            if (HEX.test(normalizedHex(value))) setHsv(toHsv(normalizedHex(value)));
          }} />
      </View>
    </View>
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}><Text style={styles.cancel}>Cancelar</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={!HEX.test(normalizedHex(hex))} onPress={() => onApply(normalizedHex(hex).toUpperCase())}
        style={[styles.button, styles.apply, !HEX.test(normalizedHex(hex)) && styles.disabled]}><Text style={styles.applyText}>Aplicar cor</Text></Pressable>
    </View>
  </ChoicePopup>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  area: { height: 200, borderRadius: 10, overflow: 'hidden', backgroundColor: palette.surface },
  handle: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderColor: '#FFFFFF', borderWidth: 2,
    marginLeft: -11, marginTop: -11, elevation: 3 },
  label: { color: palette.text, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 4 },
  hue: { height: 32, justifyContent: 'center' },
  hueGradient: { height: 12, borderRadius: 6 },
  hueHandle: { position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#FFFFFF', marginLeft: -12, elevation: 3 },
  hexRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  sample: { width: 44, height: 44, borderRadius: 9, borderWidth: 1, borderColor: palette.inputBorder },
  hexField: { flex: 1 },
  input: { minHeight: 44, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 9,
    paddingHorizontal: 12, color: palette.text, backgroundColor: palette.input, fontSize: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  cancel: { color: palette.link, fontWeight: '600' },
  apply: { backgroundColor: palette.primary },
  applyText: { color: palette.onPrimary, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
