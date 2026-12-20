import { createElement, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppearanceProvider, useAppearance } from './AppearanceProvider';
import { listCustomThemes, readAppearance, writeAppearance } from '@/data/customThemes';
import { LIGHT_COLORS } from '@/types/appearance';

const mockDb = {};
let mockSyncStatus = 'idle';
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: 'guest', isReady: true, syncStatus: mockSyncStatus }) }));
jest.mock('@/data/customThemes', () => ({ SYSTEM_APPEARANCE: { mode: 'system' }, readAppearance: jest.fn(), listCustomThemes: jest.fn(), writeAppearance: jest.fn() }));
jest.mock('@/data/localTransaction', () => ({ onLocalDataChange: () => () => undefined }));
const wrapper = ({ children }: { children: ReactNode }) => createElement(AppearanceProvider, null, children);
beforeEach(() => {
  jest.resetAllMocks(); mockSyncStatus = 'idle';
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  jest.mocked(readAppearance).mockResolvedValue({ mode: 'light' });
  jest.mocked(listCustomThemes).mockResolvedValue([]);
});
afterEach(() => jest.restoreAllMocks());

it('finishes startup after a read failure, reports a temporary visual and recovers without writing preferences', async () => {
  jest.mocked(readAppearance).mockRejectedValueOnce(new Error('read failure'));
  const hook = await renderHook(useAppearance, { wrapper });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  expect(hook.result.current.loaded).toBe(false);
  expect(hook.result.current.loadError).toBeTruthy();
  await act(async () => { await expect(hook.result.current.select({ mode: 'light' })).rejects.toThrow(); });
  expect(writeAppearance).not.toHaveBeenCalled();
  jest.mocked(readAppearance).mockResolvedValueOnce({ mode: 'dark' });
  await act(async () => { hook.result.current.retry(); });
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  expect(hook.result.current.selection.mode).toBe('dark');
  expect(hook.result.current.loadError).toBeNull();
  expect(writeAppearance).not.toHaveBeenCalled();
});

it('keeps the last complete theme when refreshing themes fails', async () => {
  const theme = { id: 'theme', name: 'Meu tema', base: 'light' as const, colors: LIGHT_COLORS };
  jest.mocked(readAppearance).mockResolvedValue({ mode: 'custom', id: 'theme' });
  jest.mocked(listCustomThemes).mockResolvedValue([theme]);
  const hook = await renderHook(useAppearance, { wrapper });
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  jest.mocked(listCustomThemes).mockRejectedValueOnce(new Error('read failure'));
  mockSyncStatus = 'synced';
  await hook.rerender(undefined);
  await waitFor(() => expect(hook.result.current.loadError).toBeTruthy());
  expect(hook.result.current.selection).toEqual({ mode: 'custom', id: 'theme' });
  expect(hook.result.current.themes).toEqual([theme]);
  expect(hook.result.current.loaded).toBe(true);
  expect(writeAppearance).not.toHaveBeenCalled();
});
