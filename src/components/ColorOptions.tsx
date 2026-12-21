import { useEffect, useState } from 'react';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useSQLiteContext } from 'expo-sqlite';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { readThemeColorChoices } from '@/data/customThemes';
import { useAuth } from '@/features/auth/AuthProvider';
import { usePalette } from '@/features/appearance/AppearanceProvider';
import { displayColor, isCustomColor, SUBJECT_COLORS, type ColorId } from '@/types/domain';
import { ChoicePopup } from './ChoicePopup';
import { ThemeColorPicker } from './ThemeColorPicker';

export function ColorOptions({ title, value, onChange, onClose }: {
  title: string; value: ColorId; onChange: (id: ColorId) => void; onClose: () => void;
}) {
  const palette = usePalette();
  const db = useSQLiteContext();
  const { ownerId } = useAuth();
  const [recent, setRecent] = useState<string[] | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [custom, setCustom] = useState(false);
  useEffect(() => {
    let active = true;
    setRecent(null);
    setReadFailed(false);
    void readThemeColorChoices(db, ownerId).then((colors) => { if (active) setRecent(colors); })
      .catch(() => { if (active) setReadFailed(true); });
    return () => { active = false; };
  }, [db, ownerId, attempt]);

  function swatch(id: ColorId, key: string) {
    const color = displayColor(id, palette.primary);
    return <Pressable key={key} accessibilityRole="radio" accessibilityLabel={`Cor ${id}`}
      accessibilityState={{ selected: color === displayColor(value, palette.primary) }} onPress={() => onChange(id)}
      style={[styles.swatch, { borderColor: color === displayColor(value, palette.primary) ? palette.control : 'transparent' }]}>
      <View style={[styles.dot, { backgroundColor: color, borderColor: palette.border }]} />
    </Pressable>;
  }

  if (custom) return <ThemeColorPicker label="Cor personalizada" initialColor={displayColor(value, palette.primary)}
    onClose={() => setCustom(false)} onApply={(color) => { if (isCustomColor(color)) onChange(color); }} />;

  return <ChoicePopup title={title} onClose={onClose}>
    <Text style={[styles.title, { color: palette.text }]}>Cores padrão</Text>
    <View style={styles.row}>
      {SUBJECT_COLORS.map(({ id }) => swatch(id, id))}
      <Pressable accessibilityRole="button" accessibilityLabel="Escolher cor personalizada" onPress={() => setCustom(true)}
        style={[styles.swatch, { borderColor: palette.border }]}>
        <FontAwesome name="eyedropper" size={17} color={palette.link} />
      </Pressable>
    </View>
    <Text style={[styles.title, styles.recentTitle, { color: palette.text }]}>Usadas recentemente</Text>
    {readFailed ? <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={styles.retry}>
      <Text accessibilityRole="alert" style={{ color: palette.link }}>Não foi possível carregar. Tentar novamente</Text>
    </Pressable> : recent === null ? <ActivityIndicator accessibilityLabel="Carregando cores recentes" color={palette.primary} />
      : recent.length ? <View style={styles.row}>{recent.filter(isCustomColor).map((color) => swatch(
        SUBJECT_COLORS.find((item) => item.value === color)?.id ?? color, color,
      ))}</View> : <Text style={{ color: palette.muted }}>Suas cores recentes aparecem aqui.</Text>}
  </ChoicePopup>;
}

const styles = StyleSheet.create({
  title: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  recentTitle: { marginTop: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  retry: { minHeight: 44, justifyContent: 'center' },
});
