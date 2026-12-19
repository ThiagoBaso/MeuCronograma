import { ADVANCED_COLOR_KEYS, type ThemeColors } from '@/types/appearance';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function luminance(color: string): number {
  if (typeof color !== 'string' || !HEX_COLOR.test(color)) throw new Error('Informe uma cor hexadecimal no formato #RRGGBB.');
  const channels = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatio(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

export function textOnColor(background: string): string {
  return contrastRatio('#FFFFFF', background) >= contrastRatio('#000000', background) ? '#FFFFFF' : '#000000';
}

export function mixColor(from: string, to: string, amount: number): string {
  return '#' + [1, 3, 5].map((index) => {
    const start = parseInt(from.slice(index, index + 2), 16);
    const end = parseInt(to.slice(index, index + 2), 16);
    return Math.round(start + (end - start) * amount).toString(16).padStart(2, '0');
  }).join('');
}

export function readableColor(color: string, background: string, ratio = 4.5): string {
  if (contrastRatio(color, background) >= ratio) return color;
  const target = textOnColor(background);
  for (let step = 1; step < 20; step++) {
    const candidate = mixColor(color, target, step / 20);
    if (contrastRatio(candidate, background) >= ratio) return candidate;
  }
  return target;
}

export function validateThemeColors(colors: ThemeColors): string[] {
  for (const key of ['primary', 'secondary', 'background', 'surface', 'text'] as const) luminance(colors[key]);
  if (colors.advanced && (typeof colors.advanced !== 'object' || Array.isArray(colors.advanced)
    || Object.keys(colors.advanced).some((key) => !ADVANCED_COLOR_KEYS.includes(key as typeof ADVANCED_COLOR_KEYS[number])))) {
    throw new Error('Opções de cores avançadas inválidas.');
  }
  for (const key of ADVANCED_COLOR_KEYS) {
    const value = colors.advanced?.[key];
    if (value !== undefined) luminance(value);
  }
  const errors: string[] = [];
  if (contrastRatio(colors.text, colors.background) < 4.5) errors.push('Texto e fundo precisam de mais contraste.');
  if (contrastRatio(colors.text, colors.surface) < 4.5) errors.push('Texto e superfícies precisam de mais contraste.');
  if (contrastRatio(colors.secondary, colors.surface) < 4.5) errors.push('A cor secundária precisa de mais contraste com as superfícies.');
  if (contrastRatio(colors.secondary, colors.background) < 4.5) errors.push('A cor secundária precisa de mais contraste com o fundo.');
  return errors;
}
