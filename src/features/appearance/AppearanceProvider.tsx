import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { DARK_COLORS, LIGHT_COLORS, type CustomTheme } from '@/types/appearance';
import { listCustomThemes, readAppearance, SYSTEM_APPEARANCE, writeAppearance, type AppearanceSelection } from '@/data/customThemes';
import { onLocalDataChange } from '@/data/localTransaction';
import { validateThemeColors } from '@/data/themeContrast';
import { useAuth } from '@/features/auth/AuthProvider';
import { createPalette, DEFAULT_PALETTE, type Palette } from './palette';

type Appearance = {
  palette: Palette;
  selection: AppearanceSelection;
  themes: CustomTheme[];
  ready: boolean;
  loaded: boolean;
  loadError: string | null;
  loading: boolean;
  retry: () => void;
  select: (selection: AppearanceSelection) => Promise<void>;
};

const defaultAppearance: Appearance = {
  palette: DEFAULT_PALETTE, selection: SYSTEM_APPEARANCE, themes: [], ready: false, loaded: false,
  loadError: null, loading: false, retry: () => undefined,
  select: async () => { throw new Error('A aparência ainda está carregando.'); },
};

const Context = createContext(defaultAppearance);
const EMPTY_THEMES: CustomTheme[] = [];

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus } = useAuth();
  const system = useColorScheme();
  const [snapshot, setSnapshot] = useState<{
    ownerId: string; selection: AppearanceSelection; themes: CustomTheme[]; loaded: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [readState, setReadState] = useState<{ ownerId: string; loading: boolean; error: string | null } | null>(null);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!isReady || !ownerId) return;
    let active = true;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      const request = ++revision;
      setReadState((previous) => ({ ownerId, loading: true, error: previous?.ownerId === ownerId ? previous.error : null }));
      try {
        const [selection, themes] = await Promise.all([readAppearance(db, ownerId), listCustomThemes(db, ownerId)]);
        if (active && request === revision) setSnapshot((previous) => {
          if (previous?.ownerId === ownerId && previous.loaded && JSON.stringify(previous.selection) === JSON.stringify(selection)
            && JSON.stringify(previous.themes) === JSON.stringify(themes)) return previous;
          return { ownerId, selection, themes, loaded: true };
        });
        if (active && request === revision) setReadState({ ownerId, loading: false, error: null });
      } catch {
        if (active && request === revision) {
          setSnapshot((previous) => previous?.ownerId === ownerId
            ? previous : { ownerId, selection: SYSTEM_APPEARANCE, themes: [], loaded: false });
          setReadState({ ownerId, loading: false, error: 'Não foi possível carregar os temas e a preferência de aparência.' });
        }
      }
    }
    function scheduleRefresh() {
      ++revision;
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 100);
    }
    void refresh();
    const unsubscribe = onLocalDataChange(scheduleRefresh);
    const appState = AppState.addEventListener('change', (state) => { if (state === 'active') scheduleRefresh(); });
    return () => { active = false; clearTimeout(timer); unsubscribe(); appState.remove(); };
  }, [db, ownerId, isReady, syncStatus, attempt]);

  const select = useCallback(async (selection: AppearanceSelection) => {
    if (snapshot?.ownerId !== ownerId || !snapshot.loaded) throw new Error('A aparência ainda não foi carregada. Tente novamente.');
    await writeAppearance(db, ownerId, selection);
    setSnapshot((previous) => previous?.ownerId === ownerId ? { ...previous, selection } : previous);
  }, [db, ownerId, snapshot]);
  const current = snapshot?.ownerId === ownerId ? snapshot : null;
  const themes = current?.themes ?? EMPTY_THEMES;
  const stored = current?.selection ?? SYSTEM_APPEARANCE;
  const custom = stored.mode === 'custom' ? themes.find(({ id }) => id === stored.id) : undefined;
  const validCustom = useMemo(() => {
    try { return custom && !validateThemeColors(custom.colors).length ? custom : undefined; }
    catch { return undefined; }
  }, [custom]);
  const selection = stored.mode === 'custom' && !validCustom ? SYSTEM_APPEARANCE : stored;
  const base = validCustom?.base ?? (selection.mode === 'dark' || (selection.mode === 'system' && system === 'dark') ? 'dark' : 'light');
  const palette = useMemo(() => createPalette(base, validCustom?.colors ?? (base === 'dark' ? DARK_COLORS : LIGHT_COLORS)),
    [base, validCustom]);
  const loadError = readState?.ownerId === ownerId ? readState.error : null;
  const loading = readState?.ownerId === ownerId ? readState.loading : false;
  const value = useMemo<Appearance>(() => ({ palette, themes, selection, select, ready: !!current,
    loaded: !!current?.loaded, loadError, loading, retry }),
    [palette, themes, selection, select, current, loadError, loading, retry]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppearance() { return useContext(Context); }
export function usePalette() { return useAppearance().palette; }

export function useThemedStyles<T>(createStyles: (palette: Palette) => T): T {
  const palette = usePalette();
  return useMemo(() => createStyles(palette), [createStyles, palette]);
}
