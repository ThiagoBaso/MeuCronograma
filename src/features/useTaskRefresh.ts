import { useCallback } from 'react';
import { Alert, AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

// Refresh at focus/resume and at local midnight. No background execution or
// internet connection is needed to catch up when the app opens again.
export function useTaskRefresh(reload: () => Promise<void>) {
  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      if (active) void reload().catch((error) => {
        if (active) Alert.alert('Não foi possível atualizar', error instanceof Error ? error.message : 'Tente novamente.');
      });
    };
    const schedule = () => {
      clearTimeout(timer);
      const nextDay = new Date();
      nextDay.setHours(24, 0, 0, 100);
      timer = setTimeout(() => { run(); schedule(); }, Math.max(100, nextDay.getTime() - Date.now()));
    };
    run();
    schedule();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') { run(); schedule(); }
    });
    return () => { active = false; clearTimeout(timer); subscription.remove(); };
  }, [reload]));
}
