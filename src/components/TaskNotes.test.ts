import { createElement } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TaskNotes } from './TaskNotes';
import { deleteTaskNote, listRoutineNotes, listTaskNotes, saveTaskNote } from '@/data/taskNotes';
import { appAlert } from '@/features/alert';
import type { TaskNote } from '@/types/domain';

let mockNotes: TaskNote[] = [];
let mockSyncStatus = 'idle';
let mockOwner = 'guest';
let mockReady = true;
const mockDb = {};
const mockSyncNow = jest.fn(async () => undefined);

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: mockOwner, isReady: mockReady, syncStatus: mockSyncStatus, syncNow: mockSyncNow }),
}));
jest.mock('@/features/alert', () => ({ appAlert: { alert: jest.fn() } }));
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

beforeEach(() => { mockNotes = []; mockSyncStatus = 'idle'; mockOwner = 'guest'; mockReady = true; jest.clearAllMocks(); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const note = (text = 'Texto original'): TaskNote => ({ id: 'note', taskId: 'task', text,
  createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z' });
async function compose(text: string) {
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), text);
}

it('keeps a new draft when dismissing its popup and restores it on reopening', async () => {
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await compose('Rascunho para continuar depois');
  expect(screen.queryByText('Novo andamento')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  expect(saveTaskNote).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Rascunho para continuar depois');
});
function confirmation() {
  const buttons = jest.mocked(appAlert.alert).mock.calls.at(-1)![2]!;
  return buttons.find(button => button.text === 'Remover')!.onPress!;
}

it.each(['task', 'owner', 'ready', 'routine'])('starts a fresh draft/session after changing %s', async (scope) => {
  const pending = deferred<TaskNote[]>();
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await compose('Rascunho privado');
  jest.mocked(listTaskNotes).mockReturnValueOnce(pending.promise);
  mockSyncStatus = 'syncing';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  if (scope === 'owner') mockOwner = 'other';
  if (scope === 'ready') mockReady = false;
  const props = scope === 'routine' ? { rootId: 'routine' } : { taskId: scope === 'task' ? 'other-task' : 'task' };
  await screen.rerender(createElement(TaskNotes, props));
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  await act(async () => pending.resolve([note('Dados da sessão anterior')]));
  expect(screen.queryByText('Dados da sessão anterior')).toBeNull();
  if (scope === 'routine') expect(listRoutineNotes).toHaveBeenCalledWith(mockDb, mockOwner, 'routine');
  else expect(listTaskNotes).toHaveBeenLastCalledWith(mockDb, mockOwner, props.taskId);
});

it.each([false, true])('ignores old save completion/error without unlocking the current operation (failure=%s)', async (failure) => {
  const oldWrite = deferred<string>();
  const newWrite = deferred<string>();
  const busy = jest.fn();
  jest.mocked(saveTaskNote).mockReturnValueOnce(oldWrite.promise).mockReturnValueOnce(newWrite.promise);
  await render(createElement(TaskNotes, { taskId: 'task', onBusyChange: busy }));
  await compose('Texto antigo');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  mockOwner = 'other';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task', onBusyChange: busy }));
  await compose('Texto atual');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  const calls = busy.mock.calls.length;
  const reads = jest.mocked(listTaskNotes).mock.calls.length;
  await act(async () => failure ? oldWrite.reject(new Error('old failure')) : oldWrite.resolve('old'));
  expect(busy).toHaveBeenCalledTimes(calls);
  expect(busy).toHaveBeenLastCalledWith(true);
  expect(listTaskNotes).toHaveBeenCalledTimes(reads);
  expect(mockSyncNow).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Texto atual');
  expect(screen.getByLabelText('Nova anotação de andamento').props.editable).toBe(false);
  await act(async () => newWrite.reject(new Error('current failure')));
  expect(busy).toHaveBeenLastCalledWith(false);
  expect(screen.getByLabelText('Nova anotação de andamento').props.editable).toBe(true);
});

it('locks repeated submissions immediately and allows a retry with the same draft after failure', async () => {
  const pending = deferred<string>();
  jest.mocked(saveTaskNote).mockReturnValueOnce(pending.promise);
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await compose('Não duplicar');
  const button = screen.getByRole('button', { name: 'Adicionar anotação' });
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(saveTaskNote).toHaveBeenCalledTimes(1);
  await act(async () => pending.reject(new Error('write failure')));
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Não duplicar');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  expect(saveTaskNote).toHaveBeenCalledTimes(2);
  expect(await screen.findByText('Não duplicar')).toBeTruthy();
});

it('consumes a removal confirmation once, even after the removal finishes', async () => {
  mockNotes = [note()];
  const pending = deferred<void>();
  jest.mocked(deleteTaskNote).mockReturnValueOnce(pending.promise);
  await render(createElement(TaskNotes, { taskId: 'task' }));
  const remove = screen.getByRole('button', { name: 'Remover anotação' });
  await fireEvent.press(remove);
  await fireEvent.press(remove);
  expect(appAlert.alert).toHaveBeenCalledTimes(1);
  const confirm = confirmation();
  await act(async () => { confirm(); confirm(); });
  expect(deleteTaskNote).toHaveBeenCalledTimes(1);
  mockNotes = [];
  await act(async () => pending.resolve());
  await act(async () => confirm());
  expect(deleteTaskNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Texto original')).toBeNull();
});

it('ignores a removal confirmation from a previous task and after controls become read-only', async () => {
  mockNotes = [note()];
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  const oldConfirm = confirmation();
  await screen.rerender(createElement(TaskNotes, { taskId: 'other' }));
  await act(async () => oldConfirm());
  expect(deleteTaskNote).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  const confirm = confirmation();
  await screen.rerender(createElement(TaskNotes, { taskId: 'other', disabled: true }));
  await act(async () => confirm());
  expect(deleteTaskNote).not.toHaveBeenCalled();
});

it.each([false, true])('ignores old removal results after changing account (failure=%s)', async (failure) => {
  mockNotes = [note()];
  const pending = deferred<void>();
  jest.mocked(deleteTaskNote).mockReturnValueOnce(pending.promise);
  const busy = jest.fn();
  await render(createElement(TaskNotes, { taskId: 'task', onBusyChange: busy }));
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  await act(async () => confirmation()());
  mockOwner = 'other'; mockNotes = [];
  await screen.rerender(createElement(TaskNotes, { taskId: 'task', onBusyChange: busy }));
  await compose('Rascunho da nova conta');
  const count = busy.mock.calls.length;
  await act(async () => failure ? pending.reject(new Error('late failure')) : pending.resolve());
  expect(busy).toHaveBeenCalledTimes(count);
  expect(mockSyncNow).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Rascunho da nova conta');
});

it.each(['save', 'delete'])('defers sync reads until %s finishes and preserves the final cards', async (operation) => {
  mockNotes = [note()];
  const write = deferred<string>();
  const removal = deferred<void>();
  const afterWrite = deferred<TaskNote[]>();
  await render(createElement(TaskNotes, { taskId: 'task' }));
  jest.mocked(listTaskNotes).mockReturnValueOnce(afterWrite.promise);
  if (operation === 'save') {
    jest.mocked(saveTaskNote).mockReturnValueOnce(write.promise);
    await compose('Card novo');
    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  } else {
    jest.mocked(deleteTaskNote).mockReturnValueOnce(removal.promise);
    await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
    await act(async () => confirmation()());
  }
  mockSyncStatus = 'syncing';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  expect(listTaskNotes).toHaveBeenCalledTimes(1);
  mockNotes = operation === 'save' ? [note('Card novo')] : [];
  await act(async () => operation === 'save' ? write.resolve('new') : removal.resolve());
  expect(listTaskNotes).toHaveBeenCalledTimes(2);
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  expect(listTaskNotes).toHaveBeenCalledTimes(2);
  await act(async () => afterWrite.resolve(mockNotes));
  expect(listTaskNotes).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('Texto original')).toBeNull();
  if (operation === 'save') expect(screen.getByText('Card novo')).toBeTruthy();
  else expect(screen.getByText('Nenhuma anotação por enquanto.')).toBeTruthy();
});

it('keeps an unsaved draft and reports the failure when a local save fails', async () => {
  jest.mocked(saveTaskNote).mockRejectedValueOnce(new Error('Falha ao salvar neste aparelho.'));
  const onDraftChange = jest.fn();
  const onBusyChange = jest.fn();
  await render(createElement(TaskNotes, { taskId: 'task', onDraftChange, onBusyChange }));
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Texto que não pode sumir.');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  await waitFor(() => expect(screen.getByText('Não foi possível salvar a anotação. Seu texto foi preservado. Tente novamente.')).toBeTruthy());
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

it('retries only the failed confirmed removal, preserves the draft and blocks repeated attempts', async () => {
  mockNotes = [note()];
  const retry = deferred<void>();
  jest.mocked(deleteTaskNote).mockRejectedValueOnce(new Error('private database details')).mockReturnValueOnce(retry.promise);
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await compose('Meu rascunho');
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  await act(async () => confirmation()());
  expect(screen.getByRole('alert').props.children).toBe('Não foi possível remover a anotação. Tente novamente.');
  expect(screen.getByText('Texto original')).toBeTruthy();
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Meu rascunho');
  // A successful background read must not erase the failed write or its retry.
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  const button = screen.getByRole('button', { name: 'Tentar remover anotação novamente' });
  const reads = jest.mocked(listTaskNotes).mock.calls.length;
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(deleteTaskNote).toHaveBeenCalledTimes(2);
  expect(deleteTaskNote).toHaveBeenLastCalledWith(mockDb, 'guest', 'note');
  expect(appAlert.alert).toHaveBeenCalledTimes(1);
  expect(listTaskNotes).toHaveBeenCalledTimes(reads);
  expect(screen.getByRole('button', { name: 'Tentar remover anotação novamente' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(screen.getByText('Removendo anotação…').props.accessibilityLiveRegion).toBe('polite');
  mockNotes = [];
  await act(async () => retry.resolve());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tentar remover anotação novamente' })).toBeNull();
  expect(screen.queryByText('Texto original')).toBeNull();
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Meu rascunho');
  expect(saveTaskNote).not.toHaveBeenCalled();
});

it('keeps failed removal retry in its account and hides it in read-only mode', async () => {
  mockNotes = [note()];
  jest.mocked(deleteTaskNote).mockRejectedValueOnce(new Error('delete failure'));
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  await act(async () => confirmation()());
  expect(screen.getByRole('button', { name: 'Tentar remover anotação novamente' })).toBeTruthy();
  await screen.rerender(createElement(TaskNotes, { taskId: 'task', readOnly: true }));
  expect(screen.queryByRole('button', { name: 'Tentar remover anotação novamente' })).toBeNull();
  mockOwner = 'other';
  await screen.rerender(createElement(TaskNotes, { taskId: 'task' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tentar remover anotação novamente' })).toBeNull();
  expect(deleteTaskNote).toHaveBeenCalledTimes(1);
});

it('retries only the list after removal succeeds but its refresh fails', async () => {
  mockNotes = [note()];
  await render(createElement(TaskNotes, { taskId: 'task' }));
  jest.mocked(listTaskNotes).mockRejectedValueOnce(new Error('read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Remover anotação' }));
  await act(async () => confirmation()());
  expect(screen.getByText('Anotação removida. Não foi possível atualizar a lista.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Tentar remover anotação novamente' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Atualizar anotações' }));
  expect(deleteTaskNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Texto original')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('announces loading, saving and refresh separately and removes progress on failure', async () => {
  const initial = deferred<TaskNote[]>();
  const saving = deferred<string>();
  const reading = deferred<TaskNote[]>();
  jest.mocked(listTaskNotes).mockReturnValueOnce(initial.promise).mockReturnValueOnce(reading.promise);
  jest.mocked(saveTaskNote).mockReturnValueOnce(saving.promise);
  await render(createElement(TaskNotes, { taskId: 'task' }));
  expect(screen.getByText('Carregando anotações…').props.accessibilityLiveRegion).toBe('polite');
  await act(async () => initial.resolve([]));
  await compose('Texto salvo');
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar anotação' }));
  expect(screen.getByText('Salvando anotação…').props.accessibilityLiveRegion).toBe('polite');
  await act(async () => saving.resolve('note'));
  expect(screen.queryByText('Salvando anotação…')).toBeNull();
  expect(screen.getByText('Atualizando anotações…').props.accessibilityLiveRegion).toBe('polite');
  await act(async () => reading.reject(new Error('refresh failure')));
  expect(screen.queryByText('Atualizando anotações…')).toBeNull();
  expect(screen.getByText('Anotação salva. Não foi possível atualizar a lista.')).toBeTruthy();
  expect(screen.queryByText(/Não foi possível salvar a anotação/)).toBeNull();
});

it('retains the edited text and uses actionable safe validation errors', async () => {
  mockNotes = [note()];
  jest.mocked(saveTaskNote).mockRejectedValueOnce(new Error('Esta anotação não está mais disponível. Atualize a lista.'));
  await render(createElement(TaskNotes, { taskId: 'task' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Editar anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Texto da anotação'), 'Edição preservada');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar anotação' }));
  expect(screen.getByRole('alert').props.children).toBe('Esta anotação não está mais disponível. Atualize a lista.');
  expect(screen.getByLabelText('Texto da anotação').props.value).toBe('Edição preservada');
  expect(screen.queryByText('Salvando anotação…')).toBeNull();
});
