import { LIGHT_COLORS, type ThemeBase, type ThemeColors } from '@/types/appearance';
import { mixColor, readableColor, textOnColor } from '@/data/themeContrast';

export function createPalette(base: ThemeBase, colors: ThemeColors) {
  const { primary, secondary, background, surface, text } = colors;
  const isDark = base === 'dark';
  const advanced = colors.advanced ?? {};
  const chrome = advanced.header ?? (isDark ? surface : primary);
  const onPrimary = textOnColor(primary);
  const onChrome = advanced.headerText ?? (advanced.header ? textOnColor(chrome) : isDark ? readableColor(text, chrome) : onPrimary);
  const raised = mixColor(surface, text, 0.045);
  const selected = mixColor(surface, secondary, 0.12);
  return {
    ...colors, isDark, onPrimary, chrome, onChrome, raised, selected,
    accent: readableColor(primary, surface),
    selectedText: readableColor(secondary, selected),
    control: readableColor(primary, surface, 3),
    muted: advanced.muted ?? readableColor(mixColor(text, surface, 0.38), surface),
    placeholder: readableColor(mixColor(text, surface, 0.45), surface),
    border: advanced.border ?? mixColor(surface, text, 0.15),
    inputBorder: readableColor(mixColor(surface, text, 0.28), surface, 3),
    danger: advanced.danger ?? readableColor(isDark ? '#FF9C99' : '#BA1A1A', surface),
    dangerFill: mixColor(surface, advanced.danger ?? '#BA1A1A', 0.12),
    warning: advanced.warning ?? readableColor(isDark ? '#F6C478' : '#8C3A00', surface),
    warningFill: mixColor(surface, advanced.warning ?? '#C45C00', 0.12),
    scrim: '#0008',
    tabBar: advanced.tabBar ?? surface,
    tabActive: advanced.tabActive ?? secondary,
    tabInactive: advanced.tabInactive ?? readableColor(mixColor(text, surface, 0.38), surface),
    link: advanced.link ?? secondary,
    input: advanced.input ?? surface,
    card: advanced.card ?? surface,
    menu: advanced.menu ?? surface,
    noteHighlight: advanced.noteHighlight ?? selected,
    noteQuote: advanced.noteQuote ?? primary,
    noteCode: advanced.noteCode ?? raised,
    noteSelection: advanced.noteSelection ?? selected,
    success: advanced.success ?? readableColor(isDark ? '#8BD7B5' : '#146C43', surface),
    completed: advanced.completed ?? readableColor(mixColor(text, surface, 0.38), surface),
  };
}

export type Palette = ReturnType<typeof createPalette>;
export const DEFAULT_PALETTE = createPalette('light', LIGHT_COLORS);
