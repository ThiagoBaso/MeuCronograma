import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ColorOptions } from './ColorOptions';
import { readThemeColorChoices } from '@/data/customThemes';

const mockDb = {};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: 'guest' }) }));
jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('@/data/customThemes', () => ({ readThemeColorChoices: jest.fn() }));

it('offers the profile’s recent colors and applies a freely chosen color through the theme picker', async () => {
  jest.mocked(readThemeColorChoices).mockResolvedValueOnce(['#123ABC']);
  const onChange = jest.fn();
  await render(createElement(ColorOptions, { title: 'Cor da disciplina', value: 'blue', onChange, onClose: jest.fn() }));
  expect(await screen.findByText('Usadas recentemente')).toBeTruthy();
  expect(readThemeColorChoices).toHaveBeenCalledWith(mockDb, 'guest');
  await fireEvent.press(await screen.findByRole('radio', { name: 'Cor #123ABC' }));
  expect(onChange).toHaveBeenLastCalledWith('#123ABC');
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher cor personalizada' }));
  await fireEvent.changeText(screen.getByLabelText('Código hexadecimal'), '#AABB77');
  await fireEvent.press(screen.getByRole('button', { name: 'Aplicar cor' }));
  expect(onChange).toHaveBeenLastCalledWith('#AABB77');
});
