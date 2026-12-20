import { createElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AuthScreen from '@/app/auth';
import { Alert } from 'react-native';

const mockSignIn = jest.fn(async (): Promise<void> => undefined);
const mockSignUp = jest.fn(async () => false);
const mockResetPassword = jest.fn(async (): Promise<void> => undefined);
const mockReplace = jest.fn();
const mockRecovery = jest.fn(async (): Promise<void> => undefined);
let mockMode: string | undefined;
let mockFocused = true;
let mockConfigured = true;

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ mode: mockMode }),
  useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(() => {
    if (mockFocused) return effect();
  }, [effect, mockFocused]),
}));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ signIn: mockSignIn, signUp: mockSignUp, requestPasswordReset: mockRecovery,
    finishPasswordReset: mockResetPassword, isConfigured: mockConfigured }),
}));

beforeEach(() => {
  jest.clearAllMocks(); mockMode = undefined; mockFocused = true; mockConfigured = true;
  mockSignIn.mockReset().mockResolvedValue(undefined);
  mockSignUp.mockReset().mockResolvedValue(false);
  mockResetPassword.mockReset().mockResolvedValue(undefined);
  mockRecovery.mockReset().mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function enterDetails(reset = false) {
  if (!reset) await fireEvent.changeText(screen.getByLabelText('E-mail'), 'teste@exemplo.com');
  await fireEvent.changeText(screen.getByLabelText(reset ? 'Nova senha' : 'Senha'), 'senha1234');
}

it.each(['signIn', 'signUp', 'recovery', 'reset'])('locks fields during %s and keeps values after a failure', async (kind) => {
  const pending = deferred<never>();
  const service = kind === 'signIn' ? mockSignIn : kind === 'signUp' ? mockSignUp : kind === 'reset' ? mockResetPassword : mockRecovery;
  service.mockReturnValueOnce(pending.promise);
  if (kind === 'reset') mockMode = 'reset';
  await render(createElement(AuthScreen));
  await enterDetails(kind === 'reset');
  if (kind === 'signUp') await fireEvent.press(screen.getByRole('tab', { name: 'Criar conta' }));
  const label = kind === 'signIn' ? 'Entrar' : kind === 'signUp' ? 'Criar conta' : kind === 'reset' ? 'Salvar nova senha' : 'Esqueci minha senha';
  await fireEvent.press(kind === 'recovery' ? screen.getByText(label) : screen.getByRole('button', { name: label }));
  expect(screen.getByLabelText(kind === 'reset' ? 'Nova senha' : 'Senha').props.editable).toBe(false);
  if (kind !== 'reset') expect(screen.getByLabelText('E-mail').props.editable).toBe(false);
  if (kind === 'signIn' || kind === 'recovery') {
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
    await fireEvent.press(screen.getByText('Esqueci minha senha'));
  }
  await act(async () => pending.reject(new Error('private authentication details')));
  expect(service).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText(kind === 'reset' ? 'Nova senha' : 'Senha').props.editable).toBe(true);
  expect(screen.getByLabelText(kind === 'reset' ? 'Nova senha' : 'Senha').props.value).toBe('senha1234');
  expect(Alert.alert).toHaveBeenCalledWith(kind === 'recovery' ? 'Não foi possível enviar' : 'Não foi possível continuar', kind === 'recovery' ? 'Tente novamente.' : 'Confira os dados e tente novamente.', undefined);
  expect(mockReplace).not.toHaveBeenCalled();
});

it.each(['signIn', 'signUp', 'recovery', 'reset'])('ignores late %s success after losing focus', async (kind) => {
  const pending = deferred<never>();
  const service = kind === 'signIn' ? mockSignIn : kind === 'signUp' ? mockSignUp : kind === 'reset' ? mockResetPassword : mockRecovery;
  service.mockReturnValueOnce(pending.promise);
  if (kind === 'reset') mockMode = 'reset';
  await render(createElement(AuthScreen));
  await enterDetails(kind === 'reset');
  if (kind === 'signUp') await fireEvent.press(screen.getByRole('tab', { name: 'Criar conta' }));
  await fireEvent.press(kind === 'recovery' ? screen.getByText('Esqueci minha senha') : screen.getByRole('button', { name: kind === 'signIn' ? 'Entrar' : kind === 'signUp' ? 'Criar conta' : 'Salvar nova senha' }));
  mockFocused = false;
  await screen.rerender(createElement(AuthScreen));
  await act(async () => pending.resolve((kind === 'signUp' ? true : undefined) as never));
  expect(mockReplace).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(screen.queryByText(/Se houver uma conta/)).toBeNull();
});

it.each(['blur', 'unmount'])('ignores late errors after %s', async (exit) => {
  const pending = deferred<void>();
  mockSignIn.mockReturnValueOnce(pending.promise);
  await render(createElement(AuthScreen));
  await enterDetails();
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  if (exit === 'unmount') await screen.unmount();
  else { mockFocused = false; await screen.rerender(createElement(AuthScreen)); }
  await act(async () => pending.reject(new Error('late failure')));
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

it('does not let a previous focus session unlock a new request', async () => {
  const old = deferred<void>(); const current = deferred<void>();
  mockSignIn.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  await render(createElement(AuthScreen)); await enterDetails();
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  mockFocused = false; await screen.rerender(createElement(AuthScreen));
  mockFocused = true; await screen.rerender(createElement(AuthScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  await act(async () => old.resolve());
  expect(screen.getByLabelText('E-mail').props.editable).toBe(false);
  expect(mockReplace).not.toHaveBeenCalled();
  await act(async () => current.reject(new Error('retry')));
  expect(screen.getByLabelText('E-mail').props.editable).toBe(true);
});

it('can retry after failure and does not issue requests without configuration', async () => {
  mockSignIn.mockRejectedValueOnce(new Error('failed'));
  await render(createElement(AuthScreen)); await enterDetails();
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  expect(mockSignIn).toHaveBeenCalledTimes(2);
  mockConfigured = false; await screen.rerender(createElement(AuthScreen));
  await fireEvent.press(screen.getByText('Esqueci minha senha'));
  expect(mockRecovery).not.toHaveBeenCalled();
});

it('switches between sign-in and sign-up while keeping the entered details', async () => {
  await render(createElement(AuthScreen));
  await fireEvent.changeText(screen.getByLabelText('E-mail'), 'teste@exemplo.com');
  await fireEvent.changeText(screen.getByLabelText('Senha'), 'senha123');
  await fireEvent.press(screen.getByRole('tab', { name: 'Criar conta' }));
  expect(screen.getByLabelText('E-mail').props.value).toBe('teste@exemplo.com');
  expect(screen.queryByText('Esqueci minha senha')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Criar conta' }));
  await waitFor(() => expect(mockSignUp).toHaveBeenCalledWith('teste@exemplo.com', 'senha123'));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/config');
});

it('keeps the recovery link flow for a new password', async () => {
  mockMode = 'reset';
  await render(createElement(AuthScreen));
  expect(screen.queryByLabelText('E-mail')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Nova senha'), 'senha123');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar nova senha' }));
  await waitFor(() => expect(mockResetPassword).toHaveBeenCalledWith('senha123'));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/config');
});

it('does not send a malformed email to login, registration or recovery', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    await render(createElement(AuthScreen));
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'sem-arroba');
    await fireEvent.changeText(screen.getByLabelText('Senha'), 'senha1234');
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
    await fireEvent.press(screen.getByText('Esqueci minha senha'));
    await fireEvent.press(screen.getByRole('tab', { name: 'Criar conta' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Criar conta' }));
    expect(mockSignIn).not.toHaveBeenCalled();
    expect(mockSignUp).not.toHaveBeenCalled();
    expect(mockRecovery).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Confira seu e-mail', expect.any(String), undefined);
  } finally { alert.mockRestore(); }
});

it.each([
  ['signIn', 'Entrando…'], ['signUp', 'Criando conta…'],
  ['recovery', 'Solicitando recuperação…'], ['reset', 'Atualizando senha…'],
])('announces the specific %s request and clears progress after completion', async (kind, message) => {
  const pending = deferred<never>();
  const service = kind === 'signIn' ? mockSignIn : kind === 'signUp' ? mockSignUp : kind === 'reset' ? mockResetPassword : mockRecovery;
  service.mockReturnValueOnce(pending.promise);
  if (kind === 'reset') mockMode = 'reset';
  await render(createElement(AuthScreen)); await enterDetails(kind === 'reset');
  if (kind === 'signUp') await fireEvent.press(screen.getByRole('tab', { name: 'Criar conta' }));
  const buttonName = kind === 'signUp' ? 'Criar conta' : kind === 'reset' ? 'Salvar nova senha' : 'Entrar';
  await fireEvent.press(screen.getByRole('button', { name: kind === 'recovery' ? 'Esqueci minha senha' : buttonName }));
  expect(screen.getByText(message).props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getByRole('button', { name: buttonName }).props.accessibilityState).toEqual({ disabled: true, busy: kind !== 'recovery' });
  if (kind === 'recovery') {
    expect(screen.getByRole('button', { name: 'Esqueci minha senha' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.queryByText('Entrando…')).toBeNull();
  }
  await act(async () => pending.resolve((kind === 'signUp' ? true : undefined) as never));
  expect(screen.queryByText(message)).toBeNull();
});

it('clears recovery guidance when the email changes and preserves password and form mode', async () => {
  await render(createElement(AuthScreen)); await enterDetails();
  await fireEvent.press(screen.getByRole('button', { name: 'Esqueci minha senha' }));
  expect(screen.getByText(/Se houver uma conta/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('E-mail'), 'outro@exemplo.com');
  expect(screen.queryByText(/Se houver uma conta/)).toBeNull();
  expect(screen.getByLabelText('Senha').props.value).toBe('senha1234');
  expect(screen.getByRole('tab', { name: 'Entrar' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Esqueci minha senha' }));
  expect(mockRecovery).toHaveBeenLastCalledWith('outro@exemplo.com');
  expect(screen.getByText(/Se houver uma conta/)).toBeTruthy();
});

it('does not leave an old recovery notice visible during a new failed request', async () => {
  await render(createElement(AuthScreen)); await enterDetails();
  await fireEvent.press(screen.getByRole('button', { name: 'Esqueci minha senha' }));
  expect(screen.getByText(/Se houver uma conta/)).toBeTruthy();
  const pending = deferred<void>(); mockRecovery.mockReturnValueOnce(pending.promise);
  await fireEvent.press(screen.getByRole('button', { name: 'Esqueci minha senha' }));
  expect(screen.queryByText(/Se houver uma conta/)).toBeNull();
  await act(async () => pending.reject(new Error('request failed')));
  expect(screen.queryByText('Solicitando recuperação…')).toBeNull();
  expect(screen.queryByText(/Se houver uma conta/)).toBeNull();
  expect(screen.getByLabelText('E-mail').props.value).toBe('teste@exemplo.com');
});

it('explains unavailable authentication with offline guidance and disables requests', async () => {
  mockConfigured = false;
  await render(createElement(AuthScreen)); await enterDetails();
  const warning = screen.getByText('O acesso à conta está indisponível. Você pode continuar usando o app offline, sem entrar em uma conta.');
  expect(warning.props.accessibilityLiveRegion).toBe('polite');
  expect(screen.queryByText(/Supabase/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Entrar' }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Esqueci minha senha' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Esqueci minha senha' }));
  expect(mockSignIn).not.toHaveBeenCalled(); expect(mockRecovery).not.toHaveBeenCalled();
});
