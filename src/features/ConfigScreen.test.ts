import { createElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ConfigScreen from '@/app/(tabs)/config';
import type { SyncStatus } from '@/features/auth/AuthProvider';

const mockDb = {};
const mockPush = jest.fn();
const mockSignOut = jest.fn<Promise<{ cleanupComplete: boolean }>, []>();
const mockSyncNow = jest.fn();
let mockGuest = false;
let mockConfigured = true;
let mockStatus: SyncStatus = 'idle';

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/data/demoData', () => ({ loadDemoData: jest.fn() }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: mockGuest ? 'guest' : 'account', email: null, isGuest: mockGuest,
    isConfigured: mockConfigured, syncStatus: mockStatus, syncMessage: null, syncNow: mockSyncNow, signOut: mockSignOut }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSignOut.mockReset();
  mockGuest = false;
  mockConfigured = true;
  mockStatus = 'idle';
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('announces synchronization status changes without interrupting other announcements', async () => {
  await render(createElement(ConfigScreen));
  expect(screen.getByRole('status')).toHaveTextContent('Aguardando sincronização');
  mockStatus = 'syncing';
  await screen.rerender(createElement(ConfigScreen));
  expect(screen.getByRole('status')).toHaveTextContent('Sincronizando…');
  mockStatus = 'synced';
  await screen.rerender(createElement(ConfigScreen));
  expect(screen.getByRole('status')).toHaveTextContent('Tudo sincronizado');
  expect(screen.getByRole('status')).toHaveProp('accessibilityLiveRegion', 'polite');
});

it('keeps the exit button named and blocks repeat requests until the pending exit fails', async () => {
  let fail!: (error: Error) => void;
  const pending = new Promise<{ cleanupComplete: boolean }>((_resolve, reject) => { fail = reject; });
  mockSignOut.mockReturnValueOnce(pending).mockResolvedValueOnce({ cleanupComplete: true });
  await render(createElement(ConfigScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Sair da conta' }));
  const exit = screen.getByRole('button', { name: 'Sair da conta', busy: true });
  expect(exit).toBeDisabled();
  expect(screen.getByText('Saindo…')).toBeTruthy();
  await fireEvent.press(exit);
  expect(mockSignOut).toHaveBeenCalledTimes(1);

  await act(async () => { fail(new Error('Falha de saída.')); });
  expect(Alert.alert).toHaveBeenCalledWith('Não foi possível sair', 'Tente novamente.', undefined);
  const retry = screen.getByRole('button', { name: 'Sair da conta' });
  expect(retry).toBeEnabled();
  await fireEvent.press(retry);
  expect(mockSignOut).toHaveBeenCalledTimes(2);
  expect(Alert.alert).toHaveBeenLastCalledWith('Você saiu da conta', 'Seus dados sincronizados foram removidos deste aparelho.', undefined);
});

it('offers offline guidance to a visitor when the cloud is unavailable', async () => {
  mockGuest = true;
  mockConfigured = false;
  await render(createElement(ConfigScreen));
  expect(screen.getByRole('status')).toHaveTextContent('Nuvem indisponível');
  expect(screen.getByText('Você pode continuar usando o app offline. Seus dados ficam neste aparelho.')).toBeTruthy();
  const login = screen.getByRole('button', { name: 'Entrar ou criar conta' });
  expect(login).toBeDisabled();
  await fireEvent.press(login);
  expect(mockPush).not.toHaveBeenCalled();
});
