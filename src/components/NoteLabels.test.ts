import { createElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NoteLabels } from './NoteLabels';
import { deleteLabel, listLabels, saveLabel, setNoteLabel } from '@/data/noteLabels';

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('@/data/noteLabels', () => ({ listLabels: jest.fn(), saveLabel: jest.fn(), setNoteLabel: jest.fn(), deleteLabel: jest.fn() }));
const db = {} as Parameters<typeof NoteLabels>[0]['db'];
const syncNow = jest.fn(async () => undefined);
const onChanged = jest.fn();
const label = { id: 'label', name: 'Revisão', selected: false };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(listLabels).mockResolvedValue([label]);
  syncNow.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

async function open() {
  await render(createElement(NoteLabels, { db, ownerId: 'guest', ensureNoteId: async () => 'note', syncNow, onChanged }));
  await fireEvent.press(screen.getByRole('button', { name: 'Gerenciar etiquetas' }));
  await screen.findByLabelText('Nome da etiqueta');
}

it.each(['create', 'rename', 'select', 'delete'])('retries only the list after a saved %s followed by a read failure', async (operation) => {
  await open();
  jest.mocked(listLabels).mockRejectedValueOnce(new Error('read failure'));
  if (operation === 'create' || operation === 'rename') {
    if (operation === 'rename') await fireEvent.press(screen.getByRole('button', { name: 'Editar Revisão' }));
    await fireEvent.changeText(screen.getByLabelText('Nome da etiqueta'), 'Prova');
    await fireEvent.press(screen.getByRole('button', { name: operation === 'create' ? 'Criar' : 'Salvar' }));
  } else if (operation === 'select') {
    await fireEvent.press(screen.getByRole('checkbox'));
  } else {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => { buttons?.find((button) => button.text === 'Excluir')?.onPress?.(); });
    await fireEvent.press(screen.getByRole('button', { name: 'Excluir Revisão' }));
  }
  expect(await screen.findByText('A alteração foi salva, mas não foi possível atualizar a lista de etiquetas.')).toBeTruthy();
  expect(syncNow).toHaveBeenCalledTimes(1);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('checkbox').props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Atualizar etiquetas' }));
  expect(screen.queryByText('A alteração foi salva, mas não foi possível atualizar a lista de etiquetas.')).toBeNull();
  expect(jest.mocked(saveLabel).mock.calls.length + jest.mocked(setNoteLabel).mock.calls.length + jest.mocked(deleteLabel).mock.calls.length).toBe(1);
  expect(screen.getByRole('checkbox').props.accessibilityState.disabled).toBe(false);
});

it('preserves the typed name when the actual write fails', async () => {
  await open();
  jest.mocked(saveLabel).mockRejectedValueOnce(new Error('write failure'));
  await fireEvent.changeText(screen.getByLabelText('Nome da etiqueta'), 'Prova');
  await fireEvent.press(screen.getByRole('button', { name: 'Criar' }));
  expect(await screen.findByText('Não foi possível atualizar as etiquetas.')).toBeTruthy();
  expect(screen.getByLabelText('Nome da etiqueta').props.value).toBe('Prova');
  expect(syncNow).not.toHaveBeenCalled();
  expect(screen.queryByText('Atualizar etiquetas')).toBeNull();
});

it('shows and names a pending opening without presenting an empty list', async () => {
  let finish!: (labels: typeof label[]) => void;
  jest.mocked(listLabels).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(NoteLabels, { db, ownerId: 'guest', ensureNoteId: async () => 'note', syncNow }));
  await fireEvent.press(screen.getByRole('button', { name: 'Gerenciar etiquetas' }));
  const button = screen.getByRole('button', { name: 'Gerenciar etiquetas' });
  expect(button.props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect(button.props.accessibilityValue.text).toBe('Abrindo etiquetas…');
  expect(screen.queryByText(/Você ainda não tem etiquetas/)).toBeNull();
  await act(async () => { finish([]); });
  expect(screen.getByText(/Você ainda não tem etiquetas/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Criar' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Gerenciar etiquetas' }).props.accessibilityState.busy).toBe(false);
});

it('announces updating while the saved labels are being read again', async () => {
  await open();
  let finish!: (labels: typeof label[]) => void;
  jest.mocked(listLabels).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await fireEvent.press(screen.getByRole('checkbox'));
  expect(screen.getByText('Atualizando etiquetas…').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getByRole('checkbox').props.accessibilityState.disabled).toBe(true);
  await act(async () => { finish([{ ...label, selected: true }]); });
  expect(screen.queryByText('Atualizando etiquetas…')).toBeNull();
  expect(screen.getByRole('checkbox').props.accessibilityState.checked).toBe(true);
});

it.each([false, true])('locks name editing and cancellation during a pending rename (failure: %s)', async (failure) => {
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Editar Revisão' }));
  await fireEvent.changeText(screen.getByLabelText('Nome da etiqueta'), 'Prova');
  let finish!: (id: string) => void;
  let fail!: (error: Error) => void;
  jest.mocked(saveLabel).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
  expect(screen.getByLabelText('Nome da etiqueta').props.editable).toBe(false);
  expect(screen.getByRole('button', { name: 'Cancelar' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Nome da etiqueta'), 'Texto concorrente');
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByLabelText('Nome da etiqueta').props.value).toBe('Prova');
  await act(async () => { if (failure) fail(new Error('write failure')); else finish('label'); });
  expect(screen.getByLabelText('Nome da etiqueta').props.editable).toBe(true);
  expect(screen.getByLabelText('Nome da etiqueta').props.value).toBe(failure ? 'Prova' : '');
  expect(saveLabel).toHaveBeenCalledTimes(1);
  expect(saveLabel).toHaveBeenCalledWith(db, 'guest', 'Prova', 'label');
});
