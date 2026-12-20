import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

// Refresh at focus/resume and at local midnight. No background execution or
// internet connection is needed to catch up when the app opens again.
export function useTaskRefresh(reload: (isCurrent: () => boolean) => Promise<void>, options?: { inline?: boolean; ready?: boolean; scope?: string }) {
  const [result, setResult] = useState<{ scope: string; loaded: boolean; error: boolean }>({ scope: '', loaded: false, error: false });
  const [loadingScope, setLoadingScope] = useState<string | null>(null);
  const sequence = useRef(0);
  const pending = useRef(false);
  const scope = options?.scope ?? '';
  const ready = options?.ready ?? true;
  const inline = options?.inline ?? false;
  const retry = useCallback(async () => {
    if (!ready) return;
    const current = ++sequence.current;
    const isCurrent = () => current === sequence.current;
    pending.current = true;
    setLoadingScope(scope);
    try {
      await reload(isCurrent);
      if (isCurrent()) setResult({ scope, loaded: true, error: false });
    } catch {
      if (isCurrent()) setResult((previous) => ({ scope, loaded: previous.scope === scope && previous.loaded, error: true }));
    } finally {
      if (isCurrent()) {
        pending.current = false;
        setLoadingScope(null);
      }
    }
  }, [ready, reload, scope]);
  const invalidate = useCallback(() => {
    sequence.current++;
    pending.current = false;
    setLoadingScope(null);
  }, []);
  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      if (!active || !ready) return;
      if (inline) void retry();
      else void reload(() => active).catch((error) => {
        if (active) Alert.alert('Não foi possível atualizar', userMessage(error, 'Tente novamente.'));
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
    return () => { active = false; invalidate(); clearTimeout(timer); subscription.remove(); };
  }, [reload, ready, inline, retry, invalidate]));
  return {
    loaded: ready && result.scope === scope && result.loaded,
    error: ready && result.scope === scope && result.error,
    loading: ready && loadingScope === scope,
    retry,
    retryIfIdle: () => { if (!pending.current) void retry(); },
    reset: () => { invalidate(); setResult({ scope, loaded: false, error: false }); },
  };
}
