import { createElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import Layout from '@/app/_layout';

let mockDatabaseReady = false;
let mockAuthReady = false;
let mockOwner = 'guest';
let mockAppearanceReady = false;

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => undefined) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: require('react-native').View }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-sqlite', () => ({ SQLiteProvider: ({ children }: { children: unknown }) => mockDatabaseReady ? children : null }));
jest.mock('@/data/database', () => ({ DATABASE_NAME: 'test.db', migrateDatabase: jest.fn() }));
jest.mock('@/features/auth/AuthProvider', () => ({
  AuthProvider: ({ children }: { children: unknown }) => children,
  useAuth: () => ({ isReady: mockAuthReady, ownerId: mockOwner }),
}));
jest.mock('@/features/ReminderProvider', () => ({ ReminderProvider: () => null }));
jest.mock('@/features/appearance/AppearanceProvider', () => ({
  AppearanceProvider: ({ children }: { children: unknown }) => children,
  useAppearance: () => ({ ready: mockAppearanceReady }),
  usePalette: () => ({ isDark: false, chrome: '#123A70', onChrome: '#FFFFFF', background: '#FFFFFF', surface: '#FFFFFF', text: '#000000', border: '#AAAAAA', secondary: '#005DB7', danger: '#BA1A1A' }),
}));
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  const Stack = ({ children }: { children: unknown }) => React.createElement(View, null, React.createElement(Text, null, 'Navegação pronta'), children);
  Stack.Screen = () => null;
  return { Stack, ThemeProvider: ({ children }: { children: unknown }) => children, DarkTheme: { colors: {} }, DefaultTheme: { colors: {} } };
});

beforeEach(() => { jest.useFakeTimers(); mockDatabaseReady = false; mockAuthReady = false; mockAppearanceReady = false; mockOwner = 'guest'; jest.clearAllMocks(); });
afterEach(() => { jest.useRealTimers(); });

it('shows the welcome screen until local data and appearance are ready', async () => {
  const view = await render(createElement(Layout));
  expect(screen.getByText('Seja bem-vindo')).toBeTruthy();
  expect(screen.queryByText('Navegação pronta')).toBeNull();
  await fireEvent(screen.getByLabelText('Meu Cronograma. Carregando aplicativo.'), 'layout');
  expect(SplashScreen.hideAsync).toHaveBeenCalled();
  mockDatabaseReady = true; mockAuthReady = true;
  await view.rerender(createElement(Layout));
  expect(screen.getByText('Seja bem-vindo')).toBeTruthy();
  mockAppearanceReady = true;
  await view.rerender(createElement(Layout));
  expect(screen.getByText('Seja bem-vindo')).toBeTruthy();
  await act(async () => { jest.advanceTimersByTime(1200); });
  await waitFor(() => expect(screen.getByText('Navegação pronta')).toBeTruthy());
  expect(screen.queryByText('Seja bem-vindo')).toBeNull();
  mockAuthReady = false; mockAppearanceReady = false;
  await view.rerender(createElement(Layout));
  expect(screen.getByText('Navegação pronta')).toBeTruthy();
  expect(screen.queryByText('Seja bem-vindo')).toBeNull();
});

it('does not trap the user on the splash if account initialization finishes without an owner', async () => {
  mockDatabaseReady = true; mockAuthReady = true; mockOwner = '';
  await render(createElement(Layout));
  await fireEvent(screen.getByLabelText('Meu Cronograma. Carregando aplicativo.'), 'layout');
  await act(async () => { jest.advanceTimersByTime(1200); });
  await waitFor(() => expect(screen.getByText('Navegação pronta')).toBeTruthy());
});
