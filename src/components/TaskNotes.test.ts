import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TaskNotes } from './TaskNotes';
import { listTaskNotes, saveTaskNote } from '@/data/taskNotes';
import type { TaskNote } from '@/types/domain';

let mockNotes: TaskNote[] = [];
let mockSyncStatus = 'idle';
const mockDb = {};
const mockSyncNow = jest.fn(async () => undefined);

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: 'guest', syncStatus: mockSyncStatus, syncNow: mockSyncNow }),
}));
jest.mock('@/data/taskNotes', () => ({
  listTaskNotes: jest.fn(async () => mockNotes.map((note) => ({ ...note }))),
  listRoutineNotes: jest.fn(async () => []),
  saveTaskNote: jest.fn(async (_db, _owner, input) => {
    const note = { id: 'note', taskId: input.taskId, text: input.text,
      createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z' };
    mockNotes = [note];
    return note.id;
  }),
  deleteTaskNote: jest.fn(async () => { mockNotes = []; }),
}));

beforeEach(() => { mockNotes = []; mockSyncStatus = 'idle'; jest.clearAllMocks(); });

it('keeps an unsaved draft and reports the failure when a local save fails', async () => {
  jest.mocked(saveTaskNote).mockRejectedValueOnce(new Error('Falha ao salvar neste aparelho.'));
  const onDraftChange = jest.fn();
  const onBusyChange = jest.fn();
  await render(createElement(TaskNotes, { taskId: 'task', onDraftChange, onBusyChange }));
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Texto que não pode sumir.');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  await waitFor(() => expect(screen.getByText('Não foi possível atualizar as anotações. Tente novamente.')).toBeTruthy());
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Texto que não pode sumir.');
  expect(onDraftChange).toHaveBeenLastCalledWith(true);
  expect(onBusyChange).toHaveBeenCalledWith(true);
  expect(onBusyChange).toHaveBeenLastCalledWith(false);
});

it('recovers in-progress edits as a new draft if syncing removes the note being edited', async () => {
  mockNotes = [{ id: 'note', taskId: 'task', text: 'Texto original',
    createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z' }];
  const element = createElement(TaskNotes, { taskId: 'task' });
  await render(element);
  await fireEvent.press(screen.getByRole('button', { name: 'Editar anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Texto da anotação'), 'Rascunho atualizado');
  mockNotes = [];
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  await waitFor(() => expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Rascunho atualizado'));
  expect(screen.getByText(/Seu texto foi preservado como rascunho/)).toBeTruthy();
  expect(saveTaskNote).not.toHaveBeenCalled();
});

it('adds a text card and clears only the saved draft, without requiring the activity to be saved again', async () => {
  const onDraftChange = jest.fn();
  await render(createElement(TaskNotes, { taskId: 'task', onDraftChange }));
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Revisei os exercícios.');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  await waitFor(() => expect(screen.getByText('Revisei os exercícios.')).toBeTruthy());
  expect(saveTaskNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  expect(onDraftChange).toHaveBeenLastCalledWith(false);
  expect(mockSyncNow).toHaveBeenCalled();
});

it('shows cancelled activity notes for reading without offering changes to the history', async () => {
  mockNotes = [{ id: 'note', taskId: 'task', text: 'Registro preservado',
    createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z' }];
  await render(createElement(TaskNotes, { taskId: 'task', readOnly: true }));
  expect(screen.getByText('Registro preservado')).toBeTruthy();
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Editar anotação' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Remover anotação' })).toBeNull();
});

it('retries only reading after a card was saved and the subsequent reload failed', async () => {
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Card salvo');
  jest.mocked(listTaskNotes).mockRejectedValueOnce(new Error('read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  expect(await screen.findByText('Anotação salva. Não foi possível atualizar a lista.')).toBeTruthy();
  expect(screen.queryByText('Nenhuma anotação por enquanto.')).toBeNull();
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Atualizar anotações' }));
  expect(await screen.findByText('Card salvo')).toBeTruthy();
  expect(saveTaskNote).toHaveBeenCalledTimes(1);
});

it('allows retrying the first read in read-only mode without creating a card', async () => {
  mockNotes = [{ id: 'note', taskId: 'task', text: 'Registro preservado', createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z' }];
  jest.mocked(listTaskNotes).mockRejectedValueOnce(new Error('read failure'));
  await render(createElement(TaskNotes, { taskId: 'task', readOnly: true }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('Nenhuma anotação por enquanto.')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar carregar anotações novamente' }));
  expect(await screen.findByText('Registro preservado')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(saveTaskNote).not.toHaveBeenCalled();
});
