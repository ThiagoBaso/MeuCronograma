import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppearanceScreen from '@/app/appearance';
import { addThemeColorChoice, deleteCustomTheme, readThemeColorChoices, saveCustomTheme } from '@/data/customThemes';
import { LIGHT_COLORS } from '@/types/appearance';

const mockDb = {};
const mockSelect = jest.fn(async () => undefined);
const mockSyncNow = jest.fn(async () => undefined);
const mockRetry = jest.fn();
let mockLoaded = true;
let mockLoadError: string | null = null;
const mockTheme = { id: 'theme', name: 'Meu tema', base: 'light', colors: LIGHT_COLORS };
jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: 'guest', syncNow: mockSyncNow }) }));
jest.mock('@/features/appearance/AppearanceProvider', () => ({
  ...jest.requireActual('@/features/appearance/AppearanceProvider'),
  useAppearance: () => ({ palette: require('@/features/appearance/palette').DEFAULT_PALETTE, ready: true, loaded: mockLoaded, loadError: mockLoadError, loading: false, retry: mockRetry,
    selection: { mode: 'light' }, themes: [mockTheme], select: mockSelect }),
}));
jest.mock('@/data/customThemes', () => ({ readThemeColorChoices: jest.fn(), saveCustomTheme: jest.fn(), deleteCustomTheme: jest.fn(), addThemeColorChoice: jest.fn() }));

beforeEach(() => { jest.clearAllMocks(); mockLoaded = true; mockLoadError = null; jest.mocked(readThemeColorChoices).mockReset().mockResolvedValue([]); });

it.each([false, true])('locks basic and advanced theme controls while saving and keeps the draft on failure (%s)', async (failure) => {
  await render(createElement(AppearanceScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Editar Meu tema' }));
  await fireEvent.changeText(screen.getByLabelText('Nome do tema'), 'Nome enviado');
  await fireEvent.press(screen.getByRole('button', { name: 'Opções avançadas' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Navegação' }));
  let finish!: (id: string) => void;
  let fail!: (error: Error) => void;
  jest.mocked(saveCustomTheme).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar tema' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar tema' }));
  expect(saveCustomTheme).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Nome do tema').props.editable).toBe(false);
  expect(screen.getByLabelText('Cor primária').props.editable).toBe(false);
  expect(screen.getByLabelText('Cabeçalho').props.editable).toBe(false);
  expect(screen.getByRole('radio', { name: 'Escura' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Nome do tema'), 'Nome concorrente');
  await fireEvent.changeText(screen.getByLabelText('Cor primária'), '#000000');
  await fireEvent.press(screen.getByRole('button', { name: 'Restaurar este grupo' }));
  await act(async () => { if (failure) fail(new Error('write failure')); else finish('theme'); });
  expect(saveCustomTheme).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ name: 'Nome enviado', colors: expect.objectContaining({ primary: LIGHT_COLORS.primary }) }));
  if (failure) {
    expect(screen.getByLabelText('Nome do tema').props.value).toBe('Nome enviado');
    expect(screen.getByLabelText('Nome do tema').props.editable).toBe(true);
  } else expect(screen.queryByLabelText('Nome do tema')).toBeNull();
});

it('blocks another theme selection while applying the previous selection', async () => {
  let finish!: () => void;
  mockSelect.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
  await render(createElement(AppearanceScreen));
  await fireEvent.press(screen.getByRole('radio', { name: 'Escuro' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Claro' }));
  expect(mockSelect).toHaveBeenCalledTimes(1);
  expect(mockSelect).toHaveBeenCalledWith({ mode: 'dark' });
  await act(async () => { finish(); });
  await fireEvent.press(screen.getByRole('radio', { name: 'Claro' }));
  expect(mockSelect).toHaveBeenCalledTimes(2);
});

it('submits only one theme deletion and allows retry after failure', async () => {
  let fail!: (error: Error) => void;
  jest.mocked(deleteCustomTheme).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValueOnce(undefined);
  await render(createElement(AppearanceScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir Meu tema' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir tema' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir tema' }));
  expect(deleteCustomTheme).toHaveBeenCalledTimes(1);
  await act(async () => { fail(new Error('write failure')); });
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir tema' }));
  expect(deleteCustomTheme).toHaveBeenCalledTimes(2);
});

it('retries saved color reads without resetting the theme draft or submitting a theme', async () => {
  jest.mocked(readThemeColorChoices).mockRejectedValueOnce(new Error('read failure')).mockResolvedValueOnce(['#123456']);
  await render(createElement(AppearanceScreen));
  await screen.findByText('Não foi possível carregar as cores salvas.');
  await fireEvent.press(screen.getByRole('button', { name: 'Criar tema' }));
  await fireEvent.changeText(screen.getByLabelText('Nome do tema'), 'Rascunho');
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar carregar cores salvas novamente' }));
  expect(screen.queryByText('Não foi possível carregar as cores salvas.')).toBeNull();
  expect(screen.getByLabelText('Nome do tema').props.value).toBe('Rascunho');
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher Cor primária' }));
  expect(screen.getByRole('radio', { name: 'Usar cor #123456' })).toBeTruthy();
  expect(saveCustomTheme).not.toHaveBeenCalled();
});

it('reports an unknown appearance without marking System as the saved preference', async () => {
  mockLoaded = false; mockLoadError = 'Não foi possível carregar os temas e a preferência de aparência.';
  await render(createElement(AppearanceScreen));
  expect(screen.getByText('O app está usando um visual temporário. Sua preferência não foi alterada.')).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Sistema' }).props.accessibilityState.selected).toBe(false);
  expect(screen.getByRole('radio', { name: 'Sistema' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar carregar aparência novamente' }));
  expect(mockRetry).toHaveBeenCalledTimes(1);
  expect(mockSelect).not.toHaveBeenCalled();
});

async function applyCustomColor() {
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher Cor primária' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar cor personalizada' }));
  await fireEvent.changeText(screen.getByLabelText('Código hexadecimal'), '#123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Aplicar cor' }));
}

it('ignores an old color read after adding a custom color', async () => {
  let finish!: (colors: string[]) => void;
  jest.mocked(readThemeColorChoices).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  jest.mocked(addThemeColorChoice).mockResolvedValueOnce(['#123456']);
  await render(createElement(AppearanceScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar tema' }));
  await applyCustomColor();
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher Cor primária' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Usar cor #1A4B8C' }));
  await act(async () => { finish(['#ABCDEF']); });
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher Cor primária' }));
  expect(screen.getByRole('radio', { name: 'Usar cor #123456' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Usar cor #ABCDEF' })).toBeNull();
});

it('retries saving the failed color without changing or saving the theme draft', async () => {
  jest.mocked(addThemeColorChoice).mockRejectedValueOnce(new Error('write failure')).mockResolvedValueOnce(['#123456']);
  await render(createElement(AppearanceScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar tema' }));
  await fireEvent.changeText(screen.getByLabelText('Nome do tema'), 'Rascunho');
  await applyCustomColor();
  expect(await screen.findByText('Não foi possível guardar a cor #123456 para uso futuro.')).toBeTruthy();
  expect(screen.getByLabelText('Cor primária').props.value).toBe('#123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar guardar cor #123456 novamente' }));
  expect(screen.queryByText('Não foi possível guardar a cor #123456 para uso futuro.')).toBeNull();
  expect(screen.getByLabelText('Nome do tema').props.value).toBe('Rascunho');
  expect(screen.getByLabelText('Cor primária').props.value).toBe('#123456');
  expect(addThemeColorChoice).toHaveBeenCalledTimes(2);
  expect(saveCustomTheme).not.toHaveBeenCalled();
});
