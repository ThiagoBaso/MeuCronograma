import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AuthScreen from '@/app/auth';
import { Alert } from 'react-native';

const mockSignIn = jest.fn(async () => undefined);
const mockSignUp = jest.fn(async () => false);
const mockResetPassword = jest.fn(async () => undefined);
const mockReplace = jest.fn();
const mockRecovery = jest.fn(async () => undefined);
let mockMode: string | undefined;

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ mode: mockMode }),
}));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ signIn: mockSignIn, signUp: mockSignUp, requestPasswordReset: mockRecovery,
    finishPasswordReset: mockResetPassword, isConfigured: true }),
}));

beforeEach(() => { jest.clearAllMocks(); mockMode = undefined; });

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
