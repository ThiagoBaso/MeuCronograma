import { contrastRatio, textOnColor, validateThemeColors } from './themeContrast';
import { DARK_COLORS, LIGHT_COLORS } from '@/types/appearance';
import { createPalette } from '@/features/appearance/palette';

it('checks readable text and selects the higher contrast button text', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBe(21);
  expect(textOnColor('#FFFFFF')).toBe('#000000');
  expect(textOnColor('#000000')).toBe('#FFFFFF');
  expect(validateThemeColors(LIGHT_COLORS)).toEqual([]);
  expect(validateThemeColors(DARK_COLORS)).toEqual([]);
  expect(validateThemeColors({ ...LIGHT_COLORS, text: '#FFFFFF' })).not.toEqual([]);
  expect(() => contrastRatio('red', '#FFFFFF')).toThrow();
});

it('uses advanced colors while preserving automatic values for older themes', () => {
  const original = createPalette('light', LIGHT_COLORS);
  const custom = createPalette('light', { ...LIGHT_COLORS, advanced: {
    header: '#123456', tabBar: '#ABCDEF', noteCode: '#223344', completed: '#556677',
  } });
  expect(custom.chrome).toBe('#123456');
  expect(custom.tabBar).toBe('#ABCDEF');
  expect(custom.noteCode).toBe('#223344');
  expect(custom.completed).toBe('#556677');
  expect(custom.menu).toBe(original.menu);
  expect(() => validateThemeColors({ ...LIGHT_COLORS, advanced: { header: 'red' } })).toThrow();
});
