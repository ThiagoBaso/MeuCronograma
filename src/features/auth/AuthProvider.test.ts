import { createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from './AuthProvider';
import { getPendingCount, synchronizeAccount } from '@/data/sync';
import { clearOwnerData } from '@/data/repositories';
import { removeImportedAttachment } from '@/features/noteAttachmentFiles';

const mockSignOut = jest.fn(async () => ({ error: null }));
const mockDb = {};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: () => ({ remove: jest.fn() }),
}));
jest.mock('@/data/database', () => ({ getGuestOwnerId: jest.fn(async () => 'guest') }));
jest.mock('@/data/repositories', () => ({ clearOwnerData: jest.fn(async () => undefined) }));
jest.mock('@/data/noteAttachments', () => ({
  assertNoUnsyncedAttachments: jest.fn(async () => undefined), ownerAttachmentKeys: jest.fn(async () => ['file']),
}));
jest.mock('@/data/attachmentTransfers', () => ({ attachmentTransferStatus: jest.fn(async () => ({ pending: 0, total: 0 })) }));
jest.mock('@/features/attachmentCloudSync', () => ({ synchronizeAttachmentFiles: jest.fn(async () => undefined) }));
jest.mock('@/features/noteAttachmentFiles', () => ({ removeImportedAttachment: jest.fn(async () => undefined) }));
jest.mock('@/data/sync', () => ({ getPendingCount: jest.fn(async () => 0), synchronizeAccount: jest.fn(async () => undefined) }));
jest.mock('@/data/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'user', email: 'user@example.test' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    signOut: (...args: unknown[]) => mockSignOut(...args as []),
  } },
}));

const wrapper = ({ children }: { children: ReactNode }) => createElement(AuthProvider, null, children);
beforeEach(() => { jest.clearAllMocks(); });

it('waits for an ongoing synchronization before removing local account data', async () => {
  let finish!: () => void;
  jest.mocked(synchronizeAccount).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(synchronizeAccount).toHaveBeenCalled());
  let result: { cleanupComplete: boolean } | undefined;
  let leaving!: Promise<void>;
  await act(async () => { leaving = hook.result.current.signOut().then((value) => { result = value; }); });
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(clearOwnerData).not.toHaveBeenCalled();
  await act(async () => { finish(); await leaving; });
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  expect(result).toEqual({ cleanupComplete: true });
});

it('reports incomplete cleanup after a successful sign-out', async () => {
  jest.mocked(removeImportedAttachment).mockRejectedValueOnce(new Error('storage error'));
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.syncStatus).toBe('synced'));
  let result: { cleanupComplete: boolean } | undefined;
  await act(async () => { result = await hook.result.current.signOut(); });
  expect(mockSignOut).toHaveBeenCalled();
  expect(result).toEqual({ cleanupComplete: false });
  expect(hook.result.current.syncMessage).toContain('não puderam ser removidos');
});

it('does not announce completion before the final pending check finishes', async () => {
  let finish!: (count: number) => void;
  jest.mocked(getPendingCount).mockResolvedValueOnce(0)
    .mockImplementationOnce(() => new Promise<number>((resolve) => { finish = resolve; }));
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(getPendingCount).toHaveBeenCalledTimes(2));
  expect(hook.result.current.syncStatus).toBe('syncing');
  await act(async () => { finish(0); });
  await waitFor(() => expect(hook.result.current.syncStatus).toBe('synced'));
});

it('runs another synchronization when a change arrives during an existing one', async () => {
  let finish!: () => void;
  jest.mocked(synchronizeAccount).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(synchronizeAccount).toHaveBeenCalledTimes(1));
  await act(async () => { void hook.result.current.syncNow(); });
  await act(async () => { finish(); });
  await waitFor(() => expect(synchronizeAccount).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(hook.result.current.syncStatus).toBe('synced'));
});

it('blocks sign-out when local changes are still pending', async () => {
  jest.mocked(getPendingCount).mockResolvedValue(1);
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.syncStatus).toBe('syncing'));
  await act(async () => {
    await expect(hook.result.current.signOut()).rejects.toThrow('sincronize as alterações');
  });
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(clearOwnerData).not.toHaveBeenCalled();
  jest.mocked(getPendingCount).mockResolvedValue(0);
});

it('reports incomplete cleanup if removing account records fails', async () => {
  jest.mocked(clearOwnerData).mockRejectedValueOnce(new Error('db error'));
  const hook = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.syncStatus).toBe('synced'));
  let result: { cleanupComplete: boolean } | undefined;
  await act(async () => { result = await hook.result.current.signOut(); });
  expect(result).toEqual({ cleanupComplete: false });
  expect(removeImportedAttachment).not.toHaveBeenCalled();
});
