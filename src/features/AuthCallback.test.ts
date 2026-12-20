import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AuthCallbackScreen from '@/app/auth/callback';

const mockExchange = jest.fn(async (): Promise<{ error: unknown }> => ({ error: null }));
const mockRouter = { replace: jest.fn() };
const mockClient = { auth: { exchangeCodeForSession: mockExchange } };
let mockParams: { code?: string | string[]; error_description?: string; type?: string };
let mockConfigured = true;
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/data/supabase', () => ({ get supabase() { return mockConfigured ? mockClient : null; } }));

beforeEach(() => {
  mockParams = { code: 'valid-code' }; mockConfigured = true;
  mockRouter.replace.mockReset(); mockExchange.mockReset().mockResolvedValue({ error: null });
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

it.each(['missing', 'array', 'description', 'unconfigured'])('stops loading for an invalid %s link and offers login', async (kind) => {
  if (kind === 'missing') mockParams = {};
  if (kind === 'array') mockParams = { code: ['first', 'second'] };
  if (kind === 'description') mockParams.error_description = 'private provider error';
  if (kind === 'unconfigured') mockConfigured = false;
  await render(createElement(AuthCallbackScreen));
  expect(screen.getByRole('alert').props.children).toContain('Não foi possível validar este link.');
  expect(screen.queryByText('Confirmando sua conta…')).toBeNull();
  expect(screen.queryByText('private provider error')).toBeNull();
  expect(mockExchange).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar para entrar' }));
  expect(mockRouter.replace).toHaveBeenCalledWith('/auth');
});

it.each(['returned', 'rejected', 'network'])('handles %s failure without leaking details or keeping progress', async (kind) => {
  if (kind === 'returned') mockExchange.mockResolvedValueOnce({ error: { message: 'private session details' } });
  else mockExchange.mockRejectedValueOnce(kind === 'network' ? new TypeError('Network request failed') : new Error('private session details'));
  await render(createElement(AuthCallbackScreen));
  expect(screen.getByRole('alert').props.children).toContain(kind === 'network' ? 'Confira sua internet' : 'Não foi possível validar este link.');
  expect(screen.queryByText('Confirmando sua conta…')).toBeNull();
  expect(screen.queryByText('private session details')).toBeNull();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Voltar para entrar' })).toBeTruthy();
});

it.each([undefined, 'recovery'])('announces progress then navigates to the correct destination (type=%s)', async (type) => {
  const pending = deferred<{ error: unknown }>();
  mockExchange.mockReturnValueOnce(pending.promise); mockParams.type = type;
  await render(createElement(AuthCallbackScreen));
  expect(screen.getByText('Confirmando sua conta…').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  await act(async () => pending.resolve({ error: null }));
  expect(mockRouter.replace).toHaveBeenCalledWith(type === 'recovery' ? '/auth?mode=reset' : '/(tabs)/config');
});

it.each([false, true])('ignores old completion after unmount (failure=%s)', async (failure) => {
  const pending = deferred<{ error: unknown }>();
  mockExchange.mockReturnValueOnce(pending.promise);
  await render(createElement(AuthCallbackScreen)); await screen.unmount();
  await act(async () => failure ? pending.reject(new Error('late failure')) : pending.resolve({ error: null }));
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it('resets an old error for a new code and ignores a previous pending result', async () => {
  mockExchange.mockResolvedValueOnce({ error: 'invalid' });
  await render(createElement(AuthCallbackScreen));
  expect(screen.getByRole('alert')).toBeTruthy();
  const old = deferred<{ error: unknown }>();
  const current = deferred<{ error: unknown }>();
  mockExchange.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  mockParams = { code: 'second' }; await screen.rerender(createElement(AuthCallbackScreen));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Confirmando sua conta…')).toBeTruthy();
  mockParams = { code: 'third', type: 'recovery' }; await screen.rerender(createElement(AuthCallbackScreen));
  await act(async () => old.reject(new Error('old failure')));
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => current.resolve({ error: null }));
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).toHaveBeenCalledWith('/auth?mode=reset');
});
