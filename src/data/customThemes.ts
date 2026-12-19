import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { ADVANCED_COLOR_KEYS, type AppearanceMode, type CustomTheme, type AdvancedColor } from '@/types/appearance';
import { queueSync } from './database';
import { validateThemeColors } from './themeContrast';
import { localTransaction } from './localTransaction';
import { nextUpdatedAt } from './time';

type ThemeRow = {
  id: string; name: string; base: CustomTheme['base'];
  primary_color: string; secondary_color: string; background_color: string; surface_color: string; text_color: string;
  advanced_colors: string;
  updated_at: string; sync_version: number;
};

export type AppearanceSelection = { mode: Exclude<AppearanceMode, 'custom'> } | { mode: 'custom'; id: string };
export const SYSTEM_APPEARANCE: AppearanceSelection = { mode: 'system' };

export async function listCustomThemes(db: SQLiteDatabase, ownerId: string): Promise<CustomTheme[]> {
  const rows = await db.getAllAsync<ThemeRow>(
    'SELECT * FROM custom_themes WHERE owner_id=? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE,id', ownerId,
  );
  return rows.map((row) => ({
    id: row.id, name: row.name, base: row.base,
    colors: { primary: row.primary_color, secondary: row.secondary_color, background: row.background_color,
      surface: row.surface_color, text: row.text_color, advanced: parseAdvancedColors(row.advanced_colors) },
  }));
}

function parseAdvancedColors(value: string): Partial<Record<AdvancedColor, string>> {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Partial<Record<AdvancedColor, string>> = {};
    for (const key of ADVANCED_COLOR_KEYS) {
      const color = (parsed as Record<string, unknown>)[key];
      if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) result[key] = color;
    }
    return result;
  } catch { return {}; }
}

export async function saveCustomTheme(db: SQLiteDatabase, ownerId: string, theme: Omit<CustomTheme, 'id'> & { id?: string }): Promise<string> {
  const name = theme.name.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('Informe um nome válido de até 80 caracteres.');
  if (theme.base !== 'light' && theme.base !== 'dark') throw new Error('Escolha uma base clara ou escura.');
  const errors = validateThemeColors(theme.colors);
  if (errors.length) throw new Error(errors.join(' '));
  return localTransaction(db, async () => {
    const old = theme.id ? await getTheme(db, ownerId, theme.id) : null;
    if (theme.id && !old) throw new Error('Este tema não está mais disponível.');
    const id = theme.id ?? randomUUID();
    const version = (old?.sync_version ?? 0) + 1;
    const { primary, secondary, background, surface, text } = theme.colors;
    await db.runAsync(`INSERT INTO custom_themes (
      id,owner_id,name,base,primary_color,secondary_color,background_color,surface_color,text_color,advanced_colors,updated_at,sync_version
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, base=excluded.base,
      primary_color=excluded.primary_color, secondary_color=excluded.secondary_color, background_color=excluded.background_color,
      surface_color=excluded.surface_color, text_color=excluded.text_color, advanced_colors=excluded.advanced_colors, updated_at=excluded.updated_at,
      sync_version=excluded.sync_version WHERE custom_themes.owner_id=excluded.owner_id`,
    id, ownerId, name, theme.base, primary, secondary, background, surface, text,
    JSON.stringify(theme.colors.advanced ?? {}), nextUpdatedAt(old?.updated_at), version);
    await queueSync(db, 'custom_themes', id, ownerId, version);
    return id;
  });
}

function getTheme(db: SQLiteDatabase, ownerId: string, id: string) {
  return db.getFirstAsync<ThemeRow>('SELECT * FROM custom_themes WHERE owner_id=? AND id=? AND deleted_at IS NULL', ownerId, id);
}

export async function deleteCustomTheme(db: SQLiteDatabase, ownerId: string, id: string): Promise<void> {
  await localTransaction(db, async () => {
    const old = await getTheme(db, ownerId, id);
    if (!old) return;
    const timestamp = nextUpdatedAt(old.updated_at);
    const version = old.sync_version + 1;
    await db.runAsync('UPDATE custom_themes SET deleted_at=?,updated_at=?,sync_version=? WHERE owner_id=? AND id=?',
      timestamp, timestamp, version, ownerId, id);
    await queueSync(db, 'custom_themes', id, ownerId, version);
  });
}

export function appearanceKey(ownerId: string) {
  return `appearance:${ownerId}`;
}

export function colorChoicesKey(ownerId: string) {
  return `appearance-colors:${ownerId}`;
}

export async function readThemeColorChoices(db: SQLiteDatabase, ownerId: string): Promise<string[]> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_meta WHERE key=?', colorChoicesKey(ownerId));
  try {
    const parsed: unknown = JSON.parse(row?.value ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))
      .map((value) => value.toUpperCase()))].slice(0, 12);
  } catch { return []; }
}

export async function addThemeColorChoice(db: SQLiteDatabase, ownerId: string, color: string): Promise<string[]> {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Informe uma cor hexadecimal válida.');
  return localTransaction(db, async () => {
    const normalized = color.toUpperCase();
    const colors = [normalized, ...(await readThemeColorChoices(db, ownerId)).filter((value) => value !== normalized)].slice(0, 12);
    await db.runAsync('INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      colorChoicesKey(ownerId), JSON.stringify(colors));
    return colors;
  });
}

export async function readAppearance(db: SQLiteDatabase, ownerId: string): Promise<AppearanceSelection> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_meta WHERE key=?', appearanceKey(ownerId));
  if (row?.value === 'light' || row?.value === 'dark') return { mode: row.value };
  if (row?.value.startsWith('custom:')) return { mode: 'custom', id: row.value.slice(7) };
  return SYSTEM_APPEARANCE;
}

export async function writeAppearance(db: SQLiteDatabase, ownerId: string, selection: AppearanceSelection): Promise<void> {
  await localTransaction(db, async () => {
    if (selection.mode === 'custom' && !await getTheme(db, ownerId, selection.id)) throw new Error('Este tema não está mais disponível.');
    const value = selection.mode === 'custom' ? `custom:${selection.id}` : selection.mode;
    await db.runAsync('INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      appearanceKey(ownerId), value);
  });
}
