import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useTaskRefresh } from './useTaskRefresh';

jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]) }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

it('distinguishes an initial failure from an empty list and allows retry', async () => {
  const reload = jest.fn().mockRejectedValueOnce(new Error('falha')).mockResolvedValueOnce(undefined);
  const hook = await renderHook(() => useTaskRefresh(reload, { inline: true, scope: 'lista' }));
  await waitFor(() => expect(hook.result.current.error).toBe(true));
  expect(hook.result.current.loaded).toBe(false);
  await act(async () => { await hook.result.current.retry(); });
  expect(hook.result.current).toMatchObject({ loaded: true, error: false });
});

it('keeps existing data visible on refresh failure', async () => {
  const reload = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('falha'));
  const hook = await renderHook(() => useTaskRefresh(reload, { inline: true, scope: 'lista' }));
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  await act(async () => { await hook.result.current.retry(); });
  expect(hook.result.current).toMatchObject({ loaded: true, error: true });
});

it('immediately blocks repeated manual retries while a read is pending', async () => {
  const pending = deferred<void>();
  const reload = jest.fn().mockRejectedValueOnce(new Error('falha')).mockReturnValueOnce(pending.promise);
  const hook = await renderHook(() => useTaskRefresh(reload, { inline: true, scope: 'lista' }));
  await waitFor(() => expect(hook.result.current.error).toBe(true));

  await act(async () => {
    hook.result.current.retryIfIdle();
    hook.result.current.retryIfIdle();
  });
  expect(reload).toHaveBeenCalledTimes(2);
  expect(hook.result.current.loading).toBe(true);

  await act(async () => { pending.resolve(); });
  expect(hook.result.current).toMatchObject({ loaded: true, error: false, loading: false });
});

it('ignores a late result from the previous selection', async () => {
  const first = deferred<string>();
  const second = deferred<string>();
  const applied: string[] = [];
  const reload = jest.fn(async (isCurrent: () => boolean) => {
    const value = await (reload.mock.calls.length === 1 ? first.promise : second.promise);
    if (isCurrent()) applied.push(value);
  });
  let scope = 'primeiro';
  const hook = await renderHook(() => useTaskRefresh(reload, { inline: true, scope }));
  scope = 'segundo';
  await hook.rerender(undefined);
  await act(async () => { second.resolve('segundo'); await second.promise; });
  await act(async () => { first.resolve('primeiro'); await first.promise; });
  expect(applied).toEqual(['segundo']);
  expect(hook.result.current).toMatchObject({ loaded: true, error: false });
});
