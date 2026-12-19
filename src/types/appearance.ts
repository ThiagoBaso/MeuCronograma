export type AppearanceMode = 'system' | 'light' | 'dark' | 'custom';
export type ThemeBase = 'light' | 'dark';

export type ThemeColors = {
  primary: string;
  secondary: string;
  background: string;
  surface: string;
  text: string;
  advanced?: Partial<Record<AdvancedColor, string>>;
};

export const ADVANCED_COLOR_KEYS = [
  'header', 'headerText', 'tabBar', 'tabActive', 'tabInactive',
  'muted', 'link', 'border', 'input', 'card', 'menu',
  'noteHighlight', 'noteQuote', 'noteCode', 'noteSelection',
  'success', 'warning', 'danger', 'completed',
] as const;
export type AdvancedColor = typeof ADVANCED_COLOR_KEYS[number];

export type CustomTheme = {
  id: string;
  name: string;
  base: ThemeBase;
  colors: ThemeColors;
};

export const LIGHT_COLORS: ThemeColors = {
  primary: '#1A4B8C', secondary: '#005DB7', background: '#F5F7FA', surface: '#FFFFFF', text: '#191C1E',
};

export const DARK_COLORS: ThemeColors = {
  primary: '#8EB9F3', secondary: '#ADC9EF', background: '#191919', surface: '#252525', text: '#F1F1EF',
};
