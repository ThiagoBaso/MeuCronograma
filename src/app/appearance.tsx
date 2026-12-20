import { userMessage } from '@/features/userMessage';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { ChoicePopup } from '@/components/ChoicePopup';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ThemeColorPicker } from '@/components/ThemeColorPicker';
import { addThemeColorChoice, deleteCustomTheme, readThemeColorChoices, saveCustomTheme } from '@/data/customThemes';
import { contrastRatio, validateThemeColors } from '@/data/themeContrast';
import { useAppearance, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import { createPalette, type Palette } from '@/features/appearance/palette';
import { useAuth } from '@/features/auth/AuthProvider';
import { DARK_COLORS, LIGHT_COLORS, type AdvancedColor, type CustomTheme, type ThemeBase, type ThemeColors } from '@/types/appearance';

const BASE_COLORS = { light: LIGHT_COLORS, dark: DARK_COLORS };
const QUICK_COLORS = ['#1A4B8C', '#005DB7', '#6545A4', '#BA1A1A', '#EA9C46', '#E7D700', '#16C979', '#FFFFFF', '#191919', '#000000'];
const MODES = [
  { id: 'system', label: 'Sistema', icon: 'adjust' },
  { id: 'light', label: 'Claro', icon: 'sun-o' },
  { id: 'dark', label: 'Escuro', icon: 'moon-o' },
] as const;
const ADVANCED_GROUPS: { title: string; fields: [AdvancedColor, string][]; baseFields?: [Exclude<keyof ThemeColors, 'advanced' | 'primary' | 'secondary'>, string][] }[] = [
  { title: 'Navegação', fields: [['header', 'Cabeçalho'], ['headerText', 'Texto e ícones do cabeçalho'], ['tabBar', 'Barra inferior'], ['tabActive', 'Item selecionado'], ['tabInactive', 'Itens não selecionados']] },
  { title: 'Conteúdo', baseFields: [['text', 'Texto principal']], fields: [['muted', 'Texto secundário'], ['link', 'Links'], ['border', 'Divisórias']] },
  { title: 'Campos e superfícies', baseFields: [['background', 'Fundo'], ['surface', 'Superfícies']], fields: [['input', 'Campos'], ['card', 'Cartões'], ['menu', 'Menus e janelas']] },
  { title: 'Editor de anotações', fields: [['noteHighlight', 'Destaque'], ['noteQuote', 'Citação'], ['noteCode', 'Código'], ['noteSelection', 'Seleção de texto']] },
  { title: 'Estados', fields: [['success', 'Sucesso'], ['warning', 'Aviso'], ['danger', 'Erro'], ['completed', 'Atividade concluída']] },
];
type Draft = Omit<CustomTheme, 'id'> & { id?: string };
type BasicColor = Exclude<keyof ThemeColors, 'advanced'>;
type ColorTarget = { key: BasicColor; label: string; advanced: false } | { key: AdvancedColor; label: string; advanced: true };

function normalizeColors(colors: ThemeColors): ThemeColors {
  const hex = (value: string) => '#' + value.trim().replace(/^#/, '').toUpperCase();
  return { primary: hex(colors.primary), secondary: hex(colors.secondary), background: hex(colors.background),
    surface: hex(colors.surface), text: hex(colors.text),
    advanced: Object.fromEntries(Object.entries(colors.advanced ?? {}).map(([key, value]) => [key, hex(value)])) };
}

export default function AppearanceScreen() {
  const { ownerId } = useAuth();
  return <AppearanceSettings key={ownerId} />;
}

function AppearanceSettings() {
  const db = useSQLiteContext();
  const { ownerId, syncNow } = useAuth();
  const { palette, selection, themes, ready, loaded, loadError, loading, retry, select } = useAppearance();
  const styles = useThemedStyles(createStyles);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<CustomTheme | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const active = useRef(true);
  const [colorTarget, setColorTarget] = useState<ColorTarget | null>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [savedColors, setSavedColors] = useState<string[]>([]);
  const [colorsError, setColorsError] = useState('');
  const [colorsLoading, setColorsLoading] = useState(false);
  const colorsReading = useRef(false);
  const colorsRequest = useRef(0);
  const colorWrites = useRef(new Set<string>());
  const [savingColors, setSavingColors] = useState(new Set<string>());
  const [failedColors, setFailedColors] = useState<string[]>([]);
  const reloadColors = useCallback(async () => {
    if (!active.current || colorsReading.current || colorWrites.current.size > 0) return;
    colorsReading.current = true;
    const request = ++colorsRequest.current;
    setColorsLoading(true);
    try {
      const colors = await readThemeColorChoices(db, ownerId);
      if (active.current && request === colorsRequest.current) { setSavedColors(colors); setColorsError(''); }
    } catch {
      if (active.current && request === colorsRequest.current) setColorsError('Não foi possível carregar as cores salvas.');
    } finally {
      if (request === colorsRequest.current) {
        colorsReading.current = false;
        if (active.current) setColorsLoading(false);
      }
    }
  }, [db, ownerId]);

  useEffect(() => {
    active.current = true;
    void reloadColors();
    return () => { active.current = false; colorsRequest.current++; colorsReading.current = false; };
  }, [reloadColors]);

  async function saveColor(value: string) {
    if (!active.current || colorWrites.current.has(value)) return;
    const request = ++colorsRequest.current;
    colorsReading.current = false; setColorsLoading(false);
    colorWrites.current.add(value); setSavingColors(new Set(colorWrites.current));
    try {
      const colors = await addThemeColorChoice(db, ownerId, value);
      if (!active.current) return;
      if (request === colorsRequest.current) { setSavedColors(colors); setColorsError(''); }
      setFailedColors((previous) => previous.filter((color) => color !== value));
    } catch {
      if (active.current) setFailedColors((previous) => [...new Set([...previous, value])]);
    } finally {
      colorWrites.current.delete(value);
      if (active.current) setSavingColors(new Set(colorWrites.current));
    }
  }

  async function run(action: () => Promise<unknown>) {
    if (!ready || !loaded || running.current || !active.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (problem) { if (active.current) setError(userMessage(problem, 'Não foi possível atualizar a aparência.')); }
    finally { running.current = false; if (active.current) setBusy(false); }
  }

  function edit(theme?: CustomTheme) {
    if (!ready || !loaded || running.current) return;
    const base = palette.isDark ? 'dark' : 'light';
    setError('');
    setAdvanced(false);
    setExpandedGroups([]);
    setDraft(theme ?? { name: '', base, colors: BASE_COLORS[base] });
  }

  function chooseBase(base: ThemeBase) {
    if (running.current || !active.current) return;
    setDraft((current) => current && current.base !== base ? { ...current, base, colors: BASE_COLORS[base] } : current);
    setError('');
  }

  function changeColor(target: ColorTarget, value: string) {
    if (running.current || !active.current) return;
    setDraft((current) => {
      if (!current) return current;
      if (!target.advanced) return { ...current, colors: { ...current.colors, [target.key]: value } };
      const advancedColors = { ...current.colors.advanced };
      if (value) advancedColors[target.key] = value; else delete advancedColors[target.key];
      return { ...current, colors: { ...current.colors, advanced: advancedColors } };
    });
  }

  function colorField(target: ColorTarget) {
    if (!draft) return null;
    const value = target.advanced ? draft.colors.advanced?.[target.key] ?? '' : draft.colors[target.key];
    const automatic = target.advanced ? preview[target.key === 'header' ? 'chrome' : target.key === 'headerText' ? 'onChrome' : target.key] : value;
    const normalizedValue = /^[0-9a-f]{6}$/i.test(value) ? `#${value}` : value;
    const sample = /^#[0-9a-f]{6}$/i.test(normalizedValue) ? normalizedValue : automatic;
    return <View key={target.key} style={styles.colorField}>
      <Text style={styles.colorLabel}>{target.label}</Text>
      <View style={styles.colorInputRow}>
        <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Escolher ${target.label}`}
          onPress={() => { if (!running.current) setColorTarget(target); }} style={[styles.colorSample, { backgroundColor: /^#[0-9a-f]{6}$/i.test(sample) ? sample : palette.surface }]} />
        <TextInput accessibilityLabel={target.label} editable={!busy} value={value} maxLength={7} style={styles.colorInput}
          placeholder={target.advanced ? 'Auto' : '#RRGGBB'} placeholderTextColor={palette.placeholder}
          autoCapitalize="characters" autoCorrect={false} onChangeText={(text) => changeColor(target, text)} />
      </View>
    </View>;
  }

  let preview = palette;
  let contrastMessage = '';
  if (draft) {
    const normalized = normalizeColors(draft.colors);
    try {
      contrastMessage = validateThemeColors(normalized).join(' ');
      preview = createPalette(draft.base, normalized);
    } catch {
      preview = createPalette(draft.base, BASE_COLORS[draft.base]);
      contrastMessage = 'Use seis dígitos hexadecimais em cada cor.';
    }
  }

  const targetValue = colorTarget && draft
    ? colorTarget.advanced ? draft.colors.advanced?.[colorTarget.key] : draft.colors[colorTarget.key]
    : undefined;
  const normalizedTarget = targetValue && /^[0-9a-f]{6}$/i.test(targetValue) ? `#${targetValue}` : targetValue;
  const selectedColor = normalizedTarget && /^#[0-9a-f]{6}$/i.test(normalizedTarget) ? normalizedTarget.toUpperCase() : undefined;
  const quickColors = [...new Set([...savedColors, ...(selectedColor ? [selectedColor] : []), ...QUICK_COLORS])];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!!loadError && <View>
        <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>
        <Text style={styles.muted}>{loaded ? 'O último visual carregado foi mantido.' : 'O app está usando um visual temporário. Sua preferência não foi alterada.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tentar carregar aparência novamente" disabled={loading}
          accessibilityState={{ busy: loading, disabled: loading }} style={styles.linkButton} onPress={retry}><Text style={styles.link}>Tentar carregar aparência novamente</Text></Pressable>
      </View>}
      {failedColors.map((value) => <View key={value}>
        <Text accessibilityRole="alert" style={styles.error}>Não foi possível guardar a cor {value} para uso futuro.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Tentar guardar cor ${value} novamente`} disabled={busy || savingColors.has(value)}
          accessibilityState={{ busy: savingColors.has(value), disabled: busy || savingColors.has(value) }} style={styles.linkButton} onPress={() => void saveColor(value)}>
          <Text style={styles.link}>Tentar guardar cor novamente</Text>
        </Pressable>
      </View>)}
      {!!colorsError && <View>
        <Text accessibilityRole="alert" style={styles.error}>{colorsError}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tentar carregar cores salvas novamente" disabled={colorsLoading || savingColors.size > 0}
          accessibilityState={{ busy: colorsLoading, disabled: colorsLoading || savingColors.size > 0 }} style={styles.linkButton} onPress={() => void reloadColors()}>
          <Text style={styles.link}>{colorsLoading ? 'Carregando cores…' : 'Tentar carregar cores salvas novamente'}</Text>
        </Pressable>
      </View>}
      {draft ? <>
        <Text style={styles.heading}>{draft.id ? 'Editar tema' : 'Novo tema'}</Text>
        <FormField label="Nome" accessibilityLabel="Nome do tema" placeholder="Ex.: Grafite e azul"
          value={draft.name} editable={!busy} maxLength={80} onChangeText={(name) => { if (!running.current) setDraft({ ...draft, name }); }} />
        <Text style={styles.label}>Base</Text>
        <View style={styles.modes}>{(['light', 'dark'] as const).map((base) =>
          <Pressable key={base} disabled={busy} accessibilityRole="radio" accessibilityState={{ selected: draft.base === base, disabled: busy }}
            style={[styles.mode, draft.base === base && styles.selected]} onPress={() => chooseBase(base)}>
            <Text style={styles.label}>{base === 'light' ? 'Clara' : 'Escura'}</Text>
          </Pressable>)}</View>
        <View style={styles.colorGrid}>
          {colorField({ key: 'primary', label: 'Cor primária', advanced: false })}
          {colorField({ key: 'secondary', label: 'Cor secundária', advanced: false })}
        </View>
        <Pressable disabled={busy} style={styles.linkButton} accessibilityRole="button" accessibilityState={{ expanded: advanced, disabled: busy }}
          onPress={() => { if (!running.current) setAdvanced(!advanced); }}><Text style={styles.link}>Opções avançadas</Text></Pressable>
        {advanced && <>
          {ADVANCED_GROUPS.map(({ title, fields, baseFields }) => {
            const expanded = expandedGroups.includes(title);
            return <View key={title}>
              <Pressable disabled={busy} style={styles.groupButton} accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }}
                onPress={() => { if (!running.current) setExpandedGroups((current) => expanded
                  ? current.filter((group) => group !== title) : [...current, title]); }}>
                <Text style={styles.label}>{title}</Text>
                <FontAwesome name={expanded ? 'chevron-up' : 'chevron-down'} size={12} color={palette.muted} />
              </Pressable>
              {expanded && <>
                <View style={styles.colorGrid}>
                  {baseFields?.map(([key, label]) => colorField({ key, label, advanced: false }))}
                  {fields.map(([key, label]) => colorField({ key, label, advanced: true }))}
                </View>
                <Pressable disabled={busy} style={styles.linkButton} accessibilityRole="button" onPress={() => {
                  if (running.current) return;
                  const colors = { ...draft.colors.advanced };
                  fields.forEach(([key]) => delete colors[key]);
                  const restored = { ...draft.colors, advanced: colors };
                  baseFields?.forEach(([key]) => { restored[key] = BASE_COLORS[draft.base][key]; });
                  setDraft({ ...draft, colors: restored });
                }}><Text style={styles.link}>Restaurar este grupo</Text></Pressable>
              </>}
            </View>;
          })}
          <Pressable disabled={busy} style={styles.linkButton} accessibilityRole="button"
            onPress={() => { if (!running.current) setDraft({ ...draft, colors: BASE_COLORS[draft.base] }); }}><Text style={styles.link}>Restaurar cores da base</Text></Pressable>
        </>}
        <View style={[styles.preview, { backgroundColor: preview.background, borderColor: preview.border }]}>
          <Text style={[styles.label, { color: preview.text }]}>Prévia</Text>
          <View style={[styles.previewCard, { backgroundColor: preview.chrome }]}>
            <Text style={{ color: preview.onChrome }}>Meu Cronograma</Text>
          </View>
          <View style={[styles.previewCard, { backgroundColor: preview.card }]}>
            <Text style={[styles.label, { color: preview.text }]}>Planejamento da semana</Text>
            <Text style={{ color: preview.muted }}>Revisar as anotações da última aula.</Text>
            <Text style={{ color: preview.link }}>Ver atividades</Text>
            <Text style={{ color: preview.text, backgroundColor: preview.input, padding: 6 }}>Campo de texto</Text>
            <Text style={{ color: preview.text, backgroundColor: preview.noteHighlight, padding: 6 }}>Destaque da anotação</Text>
            <Text style={{ color: preview.text, borderLeftWidth: 3, borderLeftColor: preview.noteQuote, padding: 6 }}>Citação</Text>
            <Text style={{ color: preview.text, backgroundColor: preview.noteCode, padding: 6 }}>Código</Text>
            <Text style={{ color: preview.text, backgroundColor: preview.noteSelection, padding: 6 }}>Texto selecionado</Text>
            <Text style={{ color: preview.text, backgroundColor: preview.menu, padding: 6 }}>Menu</Text>
            <Text style={{ color: preview.completed }}>Atividade concluída</Text>
            <Text><Text style={{ color: preview.success }}>Sucesso  </Text><Text style={{ color: preview.warning }}>Aviso  </Text><Text style={{ color: preview.danger }}>Erro</Text></Text>
            <View style={[styles.sampleButton, { backgroundColor: preview.primary }]}>
              <Text style={{ color: preview.onPrimary, fontWeight: '700' }}>Adicionar atividade</Text>
            </View>
          </View>
          <View style={[styles.previewCard, { backgroundColor: preview.tabBar, flexDirection: 'row', gap: 20 }]}>
            <Text style={{ color: preview.tabActive }}>Selecionado</Text><Text style={{ color: preview.tabInactive }}>Outros</Text>
          </View>
        </View>
        {contrastMessage ? <Text accessibilityLiveRegion="polite" style={styles.error}>{contrastMessage}</Text> : null}
        {!contrastMessage && draft.colors.advanced && (contrastRatio(preview.onChrome, preview.chrome) < 4.5
          || contrastRatio(preview.text, preview.input) < 4.5 || contrastRatio(preview.text, preview.card) < 4.5
          || contrastRatio(preview.text, preview.menu) < 4.5 || contrastRatio(preview.tabActive, preview.tabBar) < 3
          || contrastRatio(preview.tabInactive, preview.tabBar) < 3 || contrastRatio(preview.muted, preview.surface) < 4.5
          || contrastRatio(preview.link, preview.surface) < 4.5 || contrastRatio(preview.text, preview.noteHighlight) < 4.5
          || contrastRatio(preview.text, preview.noteCode) < 4.5 || contrastRatio(preview.text, preview.noteSelection) < 4.5
          || contrastRatio(preview.completed, preview.card) < 4.5 || contrastRatio(preview.success, preview.surface) < 3
          || contrastRatio(preview.warning, preview.surface) < 3 || contrastRatio(preview.danger, preview.surface) < 3) &&
          <Text accessibilityLiveRegion="polite" style={styles.error}>Algumas cores avançadas têm pouco contraste. Confira a leitura na prévia e nas telas.</Text>}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <PrimaryButton label="Salvar tema" loading={busy} disabled={!!contrastMessage || !draft.name.trim()} onPress={() => void run(async () => {
          await saveCustomTheme(db, ownerId, { ...draft, colors: normalizeColors(draft.colors) });
          if (!active.current) return;
          setDraft(null);
          void syncNow().catch(() => undefined);
        })} />
        <Pressable accessibilityRole="button" disabled={busy} style={styles.linkButton} onPress={() => { if (!running.current) { setDraft(null); setError(''); } }}>
          <Text style={styles.link}>Cancelar edição</Text>
        </Pressable>
      </> : <>
        <View style={styles.modes}>
          {MODES.map(({ id, label, icon }) => <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label} disabled={!ready || !loaded || busy}
            accessibilityState={{ selected: loaded && selection.mode === id, disabled: !ready || !loaded || busy }} style={[styles.mode, loaded && selection.mode === id && styles.selected]}
            onPress={() => void run(() => select({ mode: id }))}>
            <FontAwesome name={icon} size={19} color={selection.mode === id ? palette.selectedText : palette.muted} />
            <Text style={styles.label}>{label}</Text>
          </Pressable>)}
        </View>
        <Text style={styles.muted}>O visual escolhido é usado neste aparelho.</Text>
        <Text style={styles.heading}>Temas personalizados</Text>
        {themes.map((theme) => {
          const selected = selection.mode === 'custom' && selection.id === theme.id;
          return <View key={theme.id} style={[styles.themeRow, selected && styles.selected]}>
            <Pressable accessibilityRole="radio" accessibilityState={{ selected }} disabled={busy}
              style={styles.themeChoice} onPress={() => void run(async () => {
                const errors = validateThemeColors(theme.colors);
                if (errors.length) throw new Error(errors.join(' '));
                await select({ mode: 'custom', id: theme.id });
              })}>
              <View style={[styles.dot, { backgroundColor: theme.colors.primary }]} />
              <Text style={styles.themeName} numberOfLines={2}>{theme.name}</Text>
              {selected && <FontAwesome name="check" size={15} color={palette.selectedText} />}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${theme.name}`} disabled={busy}
              onPress={() => edit(theme)} style={styles.action}><FontAwesome name="pencil" size={16} color={palette.secondary} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Excluir ${theme.name}`} disabled={busy}
              onPress={() => setPendingDelete(theme)} style={styles.action}><FontAwesome name="trash-o" size={17} color={palette.danger} /></Pressable>
          </View>;
        })}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <PrimaryButton label="Criar tema" disabled={!ready || !loaded || busy} onPress={() => edit()} />
      </>}
      {pendingDelete && <ChoicePopup title="Excluir tema?" onClose={() => { if (!running.current) setPendingDelete(null); }}>
        <Text style={styles.muted}>{pendingDelete.name}</Text>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Excluir tema" disabled={busy} style={styles.linkButton}
          onPress={() => void run(async () => {
            await deleteCustomTheme(db, ownerId, pendingDelete.id);
            if (!active.current) return;
            setPendingDelete(null);
            void syncNow().catch(() => undefined);
          })}><Text style={styles.error}>Excluir tema</Text></Pressable>
      </ChoicePopup>}
      {colorTarget && draft && !showColorPicker && !busy && <ChoicePopup title={colorTarget.label} onClose={() => setColorTarget(null)}>
        <View style={styles.quickColors}>
          <Pressable accessibilityRole="button" accessibilityLabel="Adicionar cor personalizada" onPress={() => setShowColorPicker(true)}>
            <LinearGradient colors={['#FF3B30', '#FFC400', '#21D66F', '#00BFFF', '#814DFF', '#FF3B30']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.addColorOuter}>
              <View style={styles.addColorInner}><FontAwesome name="plus" size={17} color={palette.text} /></View>
            </LinearGradient>
          </Pressable>
          {quickColors.map((color) => <Pressable key={color} accessibilityRole="radio" accessibilityLabel={`Usar cor ${color}`}
            accessibilityState={{ selected: color === selectedColor }}
            onPress={() => { changeColor(colorTarget, color); setColorTarget(null); }}
            style={[styles.quickColor, { backgroundColor: color }, color === selectedColor && styles.quickColorSelected]} />)}
        </View>
        {colorTarget.advanced && <Pressable accessibilityRole="button" style={styles.linkButton} onPress={() => {
          changeColor(colorTarget, ''); setColorTarget(null);
        }}><Text style={styles.link}>Usar cor automática</Text></Pressable>}
      </ChoicePopup>}
      {colorTarget && draft && showColorPicker && !busy && <ThemeColorPicker key={`${colorTarget.advanced}:${colorTarget.key}`}
        label={colorTarget.label}
        initialColor={colorTarget.advanced
          ? draft.colors.advanced?.[colorTarget.key] ?? preview[colorTarget.key === 'header' ? 'chrome' : colorTarget.key === 'headerText' ? 'onChrome' : colorTarget.key]
          : draft.colors[colorTarget.key]}
        onClose={() => setShowColorPicker(false)} onApply={(value) => {
          if (running.current || !active.current) return;
          changeColor(colorTarget, value);
          setColorTarget(null);
          setShowColorPicker(false);
          void saveColor(value);
        }} />}
    </ScrollView>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 18, gap: 12, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  modes: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, minHeight: 54, gap: 6, padding: 8, justifyContent: 'center', alignItems: 'center',
    backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 12 },
  selected: { borderColor: palette.control, backgroundColor: palette.selected },
  heading: { color: palette.text, fontSize: 19, fontWeight: '700', marginTop: 4 },
  label: { color: palette.text, fontSize: 14, fontWeight: '600' },
  muted: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  error: { color: palette.danger, fontSize: 14, lineHeight: 19 },
  themeRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface,
    borderColor: palette.border, borderWidth: 1, borderRadius: 12 },
  themeChoice: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: 48 },
  themeName: { flex: 1, color: palette.text, fontSize: 15 },
  action: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: palette.control },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 12, paddingTop: 8 },
  colorField: { width: '48%', flexGrow: 1, minWidth: 130, maxWidth: '100%' },
  colorLabel: { color: palette.text, fontSize: 13, fontWeight: '600', minHeight: 36 },
  colorInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  colorSample: { width: 42, height: 42, borderRadius: 9, borderWidth: 1, borderColor: palette.inputBorder },
  quickColors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 12 },
  quickColor: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: palette.inputBorder },
  quickColorSelected: { borderWidth: 3, borderColor: palette.control },
  addColorOuter: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  addColorInner: { width: 34, height: 34, borderRadius: 17, backgroundColor: palette.menu, alignItems: 'center', justifyContent: 'center' },
  colorInput: { flex: 1, minWidth: 0, minHeight: 42, paddingHorizontal: 6, borderWidth: 1,
    borderColor: palette.inputBorder, borderRadius: 9, backgroundColor: palette.input, color: palette.text, fontSize: 13 },
  groupButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: palette.border },
  linkButton: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 4 },
  link: { color: palette.link, fontSize: 14, fontWeight: '600' },
  preview: { padding: 14, borderWidth: 1, borderRadius: 12, gap: 8 },
  previewCard: { padding: 12, borderRadius: 10, gap: 8 },
  sampleButton: { alignSelf: 'flex-start', borderRadius: 8, padding: 10 },
});
