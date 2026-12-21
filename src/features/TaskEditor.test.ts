import { createElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import TasksScreen from '@/app/(tabs)/tasks';
import { deleteTask, listTasks, saveTask, setTaskCompleted } from '@/data/repositories';
import { getRoutineForEdit, listRoutineDates, openRoutineDate, saveRecurringTask, stopRecurringTask, updateRoutine } from '@/data/recurringTasks';
import { shiftDateKey } from '@/data/recurrence';
import { requestReminderPermission, reconcileReminders } from '@/features/reminders';
import { formatDateDisplay, localDateKey } from '@/data/time';
import { listTaskNotes } from '@/data/taskNotes';
import type { TaskWithSubject } from '@/types/domain';

const mockDb = {};
const mockSyncNow = jest.fn(async () => undefined);
let mockOwnerId = 'guest';
let mockGuest = true;
let mockSyncStatus = 'idle';
const mockFocusCleanups = new Set<() => void>();
const mockTask: TaskWithSubject = {
  id: 'task', title: 'Revisar capítulo', description: 'Revisar o capítulo três.', subjectId: null,
  subjectName: 'Sem disciplina', subjectColorId: null, subjectArchivedAt: null,
  dueDate: '2026-12-12', dueTime: null, reminderMinutes: null, colorId: 'red', completed: false, completedAt: null,
  seriesId: null, recurrenceRootId: null, occurrenceDate: null, isOverride: false,
  missedPolicy: 'carry', updatedAt: '2026-12-12T12:00:00.000Z', status: 'pending', recurrence: null,
};

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('@/features/reminders', () => ({ requestReminderPermission: jest.fn(async () => 'granted'), requestExactReminderPermission: jest.fn(), reconcileReminders: jest.fn(async () => undefined) }));
// A renderização da paleta usa animações nativas; este teste verifica o fluxo do seletor.
jest.mock('@/components/ColorOptions', () => ({ ColorOptions: ({ onChange }: { onChange: (value: string) => void }) =>
  require('react').createElement(require('react-native').Pressable, { accessibilityLabel: 'Cor blue', onPress: () => onChange('blue') }) }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: mockOwnerId, isGuest: mockGuest, isReady: true, syncStatus: mockSyncStatus, syncNow: mockSyncNow }),
}));
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(() => {
  const cleanup = effect();
  if (!cleanup) return;
  mockFocusCleanups.add(cleanup);
  return () => { mockFocusCleanups.delete(cleanup); cleanup(); };
}, [effect]) }));
jest.mock('@/data/repositories', () => ({
  listTasks: jest.fn(async () => [{ ...mockTask }]), listSubjects: jest.fn(async () => []),
  saveTask: jest.fn(async () => 'task'), setTaskCompleted: jest.fn(async () => undefined), deleteTask: jest.fn(async () => undefined),
}));
jest.mock('@/data/recurringTasks', () => ({
  refreshRecurringTasks: jest.fn(async () => undefined), saveRecurringTask: jest.fn(async () => undefined),
  stopRecurringTask: jest.fn(async () => undefined),
  getRoutineForEdit: jest.fn(), updateRoutine: jest.fn(async () => undefined), listRoutineDates: jest.fn(), openRoutineDate: jest.fn(),
}));
jest.mock('@/data/taskNotes', () => ({
  listTaskNotes: jest.fn(async () => [{ id: 'note', taskId: 'task', text: 'Já revisei a primeira parte.',
    createdAt: '2026-12-12T12:00:00.000Z', updatedAt: '2026-12-12T12:00:00.000Z' }]),
  listRoutineNotes: jest.fn(async () => []), saveTaskNote: jest.fn(async () => 'note'), deleteTaskNote: jest.fn(async () => undefined),
}));

beforeEach(() => {
  jest.clearAllMocks(); mockOwnerId = 'guest'; mockGuest = true; mockSyncStatus = 'idle'; mockFocusCleanups.clear();
  jest.spyOn(Alert, 'alert').mockImplementation((title, _message, buttons) => {
    if (title === 'Concluir atividade?') buttons?.find((button) => button.text === 'Concluir')?.onPress?.();
  });
});
afterEach(() => jest.restoreAllMocks());

function dailyOccurrences(offsets: number[]) {
  const today = new Date();
  return offsets.map((offset) => {
    const date = localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
    return { ...mockTask, id: `daily-${offset}`, recurrenceRootId: 'daily', seriesId: 'series', dueDate: date, occurrenceDate: date };
  });
}

it('edits the base rule even when the featured date has a custom title', async () => {
  const [featured] = dailyOccurrences([0]);
  const date = localDateKey();
  const draft = {
    rootId: 'daily', seriesId: 'series', updatedAt: featured.updatedAt,
    input: { title: 'Título da regra', description: '', colorId: featured.colorId, subjectId: null, dueDate: date },
    rule: { frequency: 'daily' as const, weekdays: [], startDate: date, anchorDate: date, endDate: null, missedPolicy: 'carry' as const },
  };
  jest.mocked(listTasks).mockResolvedValueOnce([{ ...featured, title: 'Só hoje', isOverride: true }]);
  jest.mocked(getRoutineForEdit).mockResolvedValueOnce(draft);
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir rotina Só hoje' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Editar rotina' }));
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('Título da regra');
  await fireEvent.changeText(screen.getByLabelText('Título da atividade'), 'Novo nome');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar rotina' }));
  expect(updateRoutine).toHaveBeenCalledWith(mockDb, 'guest', draft, expect.objectContaining({ title: 'Novo nome' }), expect.objectContaining({ frequency: 'daily' }));
  expect(saveRecurringTask).not.toHaveBeenCalled();
  expect(await screen.findByText('Detalhes da rotina')).toBeTruthy();
});

it('loads distant dates without opening records and only opens the chosen date for editing', async () => {
  const [featured, distant] = dailyOccurrences([0, 61]);
  const date = distant.dueDate;
  const preview = { date, occurrenceDate: date, title: featured.title, time: null, taskId: null };
  jest.mocked(listTasks).mockResolvedValueOnce([featured]);
  jest.mocked(listRoutineDates).mockResolvedValueOnce({ occurrences: [], hasLaterDates: true })
    .mockResolvedValue({ occurrences: [preview], hasLaterDates: true });
  jest.mocked(openRoutineDate).mockResolvedValueOnce({ id: distant.id, changed: true });
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir rotina Revisar capítulo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver todas as ocorrências' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver próximas datas' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Próximo período' }));
  expect(listRoutineDates).toHaveBeenLastCalledWith(mockDb, 'guest', 'daily', shiftDateKey(localDateKey(), 61), shiftDateKey(localDateKey(), 90));
  expect(openRoutineDate).not.toHaveBeenCalled();
  jest.mocked(listTasks).mockResolvedValueOnce([distant]);
  await fireEvent.press(await screen.findByRole('button', { name: `Editar ocorrência de ${formatDateDisplay(date)}` }));
  expect(openRoutineDate).toHaveBeenCalledWith(mockDb, 'guest', 'daily', date, date);
  expect(await screen.findByText('Editar atividade')).toBeTruthy();
  expect(listTaskNotes).toHaveBeenLastCalledWith(mockDb, 'guest', distant.id);
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(await screen.findByRole('button', { name: `Editar ocorrência de ${formatDateDisplay(date)}` })).toBeTruthy();
});

it('opens routine details from one card and returns to the expanded dates after editing an occurrence', async () => {
  const occurrences = dailyOccurrences([-2, -1, 0, 1]);
  jest.mocked(listTasks).mockResolvedValueOnce(occurrences);
  await render(createElement(TasksScreen));
  expect(await screen.findByText('2 atrasos')).toBeTruthy();
  expect(screen.getAllByText('Revisar capítulo')).toHaveLength(1);
  expect(screen.getByText('1 atividade pendente')).toBeTruthy();
  expect(screen.queryByText('Ver datas')).toBeNull();
  expect(screen.queryByLabelText('Concluir Revisar capítulo')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir rotina Revisar capítulo' }));
  expect(screen.getByText('Ocorrência de hoje')).toBeTruthy();
  expect(screen.queryByText('Atrasadas')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Ver todas as ocorrências' }));
  for (const heading of ['Atrasadas', 'Hoje', 'Próximas']) expect(screen.getByRole('header', { name: heading })).toBeTruthy();
  const overdue = occurrences[0];
  await fireEvent.press(screen.getByRole('button', { name: `Editar ocorrência de ${formatDateDisplay(overdue.dueDate)}` }));
  expect(screen.getByText('Editar atividade')).toBeTruthy();
  expect(listTaskNotes).toHaveBeenLastCalledWith(mockDb, 'guest', overdue.id);
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(screen.getByRole('button', { name: 'Ocultar ocorrências' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(screen.queryByText('Atrasadas')).toBeNull();
  expect(screen.getAllByText('Revisar capítulo')).toHaveLength(1);
});

it('updates the overdue count and featured date without closing details, then opens history after the last pending date', async () => {
  const [first, second, today, tomorrow] = dailyOccurrences([-2, -1, 0, 1]);
  jest.mocked(listTasks).mockResolvedValueOnce([first, second, today, tomorrow]);
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir rotina Revisar capítulo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver todas as ocorrências' }));
  jest.mocked(listTasks).mockResolvedValueOnce([second, today, tomorrow]);
  await fireEvent.press(screen.getByRole('button', { name: `Concluir ocorrência de ${formatDateDisplay(first.dueDate)}` }));
  expect(setTaskCompleted).toHaveBeenLastCalledWith(mockDb, 'guest', first.id, true);
  expect((await screen.findAllByText('1 atraso')).length).toBeGreaterThan(0);
  jest.mocked(listTasks).mockResolvedValueOnce([second, tomorrow]);
  await fireEvent.press(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' }));
  expect(setTaskCompleted).toHaveBeenLastCalledWith(mockDb, 'guest', today.id, true);
  expect(await screen.findByText('Próxima ocorrência')).toBeTruthy();
  jest.mocked(listTasks).mockResolvedValueOnce([second]);
  await fireEvent.press(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' }));
  expect(setTaskCompleted).toHaveBeenLastCalledWith(mockDb, 'guest', tomorrow.id, true);
  expect(await screen.findByText('Ocorrência atrasada mais antiga')).toBeTruthy();
  jest.mocked(listTasks).mockResolvedValueOnce([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' }));
  expect(await screen.findByText('Nenhuma ocorrência pendente')).toBeTruthy();
  jest.mocked(listTasks).mockResolvedValueOnce([{ ...first, status: 'completed', completed: true }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  expect(await screen.findByText('Concluída')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(screen.getByText('Nenhuma ocorrência pendente')).toBeTruthy();
});

it('keeps the exact occurrence available after a failed completion and retries only the read after a committed completion', async () => {
  const [today, tomorrow] = dailyOccurrences([0, 1]);
  jest.mocked(listTasks).mockResolvedValueOnce([today, tomorrow]);
  jest.mocked(setTaskCompleted).mockRejectedValueOnce(new Error('write error'));
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir rotina Revisar capítulo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' }));
  expect(Alert.alert).toHaveBeenCalledWith('Não foi possível atualizar', 'Tente novamente.', undefined);
  expect(screen.getByText('Ocorrência de hoje')).toBeTruthy();
  jest.mocked(listTasks).mockRejectedValueOnce(new Error('read error'));
  await fireEvent.press(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' }));
  expect(await screen.findByText('Não foi possível atualizar as ocorrências.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Concluir ocorrência em destaque' })).toBeDisabled();
  jest.mocked(listTasks).mockResolvedValueOnce([tomorrow]);
  const retry = screen.getAllByRole('button', { name: 'Tentar novamente' }).at(-1)!;
  await fireEvent.press(retry);
  expect(await screen.findByText('Próxima ocorrência')).toBeTruthy();
  expect(setTaskCompleted).toHaveBeenCalledTimes(2);
  expect(setTaskCompleted).toHaveBeenLastCalledWith(mockDb, 'guest', today.id, true);
});

async function openTask() {
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByText('Revisar capítulo'));
  const editOccurrence = screen.queryByRole('button', { name: 'Editar ocorrência em destaque' });
  if (editOccurrence) await fireEvent.press(editOccurrence);
  await screen.findByText('Já revisei a primeira parte.');
}

async function leaveSession(exit: string) {
  if (exit === 'account') { mockOwnerId = 'other'; mockGuest = false; await screen.rerender(createElement(TasksScreen)); }
  else await act(async () => { for (const cleanup of [...mockFocusCleanups]) cleanup(); });
}

async function prepareChange(operation: string) {
  if (operation !== 'delete') jest.mocked(listTasks).mockResolvedValueOnce([{ ...mockTask, seriesId: 'series', recurrenceRootId: 'root' }]);
  await openTask();
  if (operation === 'following') {
    await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
    await fireEvent.press(screen.getByText('Encerrar próximas repetições'));
  } else await fireEvent.press(screen.getByLabelText(operation === 'delete' ? 'Excluir atividade' : 'Cancelar ocorrência'));
  return jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress!;
}

it.each(['delete', 'cancel', 'following'])('ignores an old %s confirmation after leaving the screen', async (operation) => {
  const confirm = await prepareChange(operation);
  await leaveSession('blur');
  await act(async () => { confirm(); });
  expect(deleteTask).not.toHaveBeenCalled();
  expect(stopRecurringTask).not.toHaveBeenCalled();
});

it.each(['delete', 'cancel', 'following'])('ignores a completed %s write after account change without closing the new form', async (operation) => {
  let finish!: () => void;
  if (operation === 'delete') jest.mocked(deleteTask).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  else jest.mocked(stopRecurringTask).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const confirm = await prepareChange(operation);
  await act(async () => { confirm(); confirm(); });
  expect(operation === 'delete' ? deleteTask : stopRecurringTask).toHaveBeenCalledTimes(1);
  await leaveSession('account');
  await fireEvent.press(await screen.findByRole('button', { name: 'Editar atividade Revisar capítulo' }));
  jest.mocked(Alert.alert).mockClear();
  await act(async () => { finish(); });
  expect(screen.getByLabelText('Título da atividade').props.value).toBe(mockTask.title);
  expect(mockSyncNow).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
});

it.each(['delete', 'cancel', 'following'])('suppresses an old %s error after focus loss', async (operation) => {
  let fail!: (error: Error) => void;
  if (operation === 'delete') jest.mocked(deleteTask).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  else jest.mocked(stopRecurringTask).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  const confirm = await prepareChange(operation);
  await act(async () => { confirm(); });
  await leaveSession('blur');
  jest.mocked(Alert.alert).mockClear();
  await act(async () => { fail(new Error('old write failure')); });
  expect(Alert.alert).not.toHaveBeenCalled();
});

it('ignores a confirmation after closing and reopening the activity form', async () => {
  const confirm = await prepareChange('delete');
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Editar atividade Revisar capítulo' }));
  await act(async () => { confirm(); });
  expect(deleteTask).not.toHaveBeenCalled();
});

it.each([['blur', false], ['blur', true], ['account', false], ['account', true]] as const)('ignores a pending save after %s (failure: %s)', async (exit, failure) => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '0800');
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'No horário' }));
  let finish!: (id: string) => void;
  let fail!: (error: Error) => void;
  jest.mocked(saveTask).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await leaveSession(exit);
  await act(async () => { if (failure) fail(new Error('old failure')); else finish('task'); });
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockSyncNow).not.toHaveBeenCalled();
  expect(requestReminderPermission).not.toHaveBeenCalled();
  if (exit === 'blur') expect(screen.getByLabelText('Título da atividade').props.value).toBe(mockTask.title);
});

it.each([['blur', 'denied'], ['blur', 'error'], ['account', 'denied'], ['account', 'error']])('ignores a reminder permission result after %s (%s)', async (exit, outcome) => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '0800');
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'No horário' }));
  let finish!: (permission: 'denied') => void;
  let fail!: (error: Error) => void;
  jest.mocked(requestReminderPermission).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await leaveSession(exit);
  await act(async () => { if (outcome === 'error') fail(new Error('old permission failure')); else finish('denied'); });
  expect(saveTask).toHaveBeenCalledTimes(1);
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(reconcileReminders).not.toHaveBeenCalled();
});

it.each([false, true])('blocks repeated completion writes and unlocks after finishing (failure: %s)', async (failure) => {
  await render(createElement(TasksScreen));
  const checkbox = await screen.findByLabelText('Concluir Revisar capítulo');
  let finish!: () => void;
  let fail!: (error: Error) => void;
  jest.mocked(setTaskCompleted).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent(checkbox, 'valueChange', true);
  expect(screen.getByText('Atualizando atividade…').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getByLabelText('Concluir Revisar capítulo').props.accessibilityState.disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Editar atividade Revisar capítulo' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Editar atividade Revisar capítulo' }));
  expect(screen.queryByLabelText('Título da atividade')).toBeNull();
  await fireEvent(screen.getByLabelText('Concluir Revisar capítulo'), 'valueChange', true);
  expect(setTaskCompleted).toHaveBeenCalledTimes(1);
  await act(async () => { if (failure) fail(new Error('write failed')); else finish(); });
  expect(screen.getByLabelText('Concluir Revisar capítulo').props.accessibilityState.disabled).toBe(false);
  expect(screen.queryByText('Atualizando atividade…')).toBeNull();
  expect(screen.getByRole('button', { name: 'Editar atividade Revisar capítulo' }).props.accessibilityState.disabled).toBe(false);
  if (failure) {
    await fireEvent(screen.getByLabelText('Concluir Revisar capítulo'), 'valueChange', true);
    expect(setTaskCompleted).toHaveBeenCalledTimes(2);
  }
});

it.each([
  [true, 'offline', 'Ela será removida deste aparelho.'],
  [false, 'offline', 'Ela será removida deste aparelho. A exclusão será enviada à sua conta quando houver conexão.'],
  [false, 'synced', 'Ela será removida deste aparelho. A exclusão será enviada à sua conta na próxima sincronização.'],
])('explains task deletion for guest=%s, sync=%s', async (guest, status, message) => {
  mockGuest = Boolean(guest); mockSyncStatus = String(status);
  await openTask();
  await fireEvent.press(screen.getByLabelText('Excluir atividade'));
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.slice(0, 2)).toEqual(['Excluir atividade?', message]);
});

it('opens the existing form from the footer when the activities list is empty', async () => {
  jest.mocked(listTasks).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  await render(createElement(TasksScreen));
  await screen.findByText('0 atividades pendentes');
  expect(screen.queryByText('Criar atividade')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar atividade' }));
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Salvar atividade' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  await fireEvent.press(screen.getByText('Ver histórico'));
  await screen.findByText('Nenhuma atividade no histórico');
  expect(screen.getByRole('button', { name: 'Adicionar atividade' })).toBeEnabled();
});

it('shows initial load failure in the summary instead of indefinite loading and allows retry', async () => {
  let finish!: (tasks: TaskWithSubject[]) => void;
  const pending = new Promise<TaskWithSubject[]>((resolve) => { finish = resolve; });
  jest.mocked(listTasks).mockRejectedValueOnce(new Error('read failure')).mockReturnValueOnce(pending);
  await render(createElement(TasksScreen));
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('Não foi possível carregar as atividades');
  expect(error).toHaveProp('accessibilityLiveRegion', 'assertive');
  expect(screen.queryByText('Carregando atividades')).toBeNull();
  expect(screen.queryByText('Nenhuma atividade por enquanto')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(listTasks).toHaveBeenCalledTimes(2);
  await act(async () => { finish([mockTask]); });
  expect(screen.getByText('1 atividade pendente')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps the activity cards and summary available during a background refresh and after a read failure', async () => {
  let fail!: (reason: Error) => void;
  const pending = new Promise<TaskWithSubject[]>((_resolve, reject) => { fail = reject; });
  jest.mocked(listTasks).mockResolvedValueOnce([mockTask]).mockReturnValueOnce(pending);
  await render(createElement(TasksScreen));
  await screen.findByText('1 atividade pendente');
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(TasksScreen));
  expect(screen.getByText('Atualizando atividades…')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(screen.getByText(mockTask.title)).toBeTruthy();
  expect(screen.getByText('1 atividade pendente')).toBeTruthy();

  await act(async () => { fail(new Error('read failure')); });
  expect(screen.queryByText('Atualizando atividades…')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível atualizar as atividades.');
  expect(screen.getByText(mockTask.title)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
});

it('shows pending routine history, prevents duplicate reads and ignores the result after closing', async () => {
  jest.mocked(listTasks).mockResolvedValueOnce([{ ...mockTask, seriesId: 'series', recurrenceRootId: 'root' },
    { ...mockTask, id: 'other', title: 'Outra rotina', seriesId: 'other-series', recurrenceRootId: 'other-root' }]);
  await openTask();
  let finish!: (tasks: TaskWithSubject[]) => void;
  jest.mocked(listTasks).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  expect(screen.getByText('Carregando histórico da rotina…')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ver histórico da rotina' }).props.accessibilityState.busy).toBe(true);
  const calls = jest.mocked(listTasks).mock.calls.length;
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  expect(listTasks).toHaveBeenCalledTimes(calls);
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir rotina Outra rotina' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Editar ocorrência em destaque' }));
  await act(async () => { finish([{ ...mockTask, recurrenceRootId: 'root' }]); });
  expect(screen.queryByText('Histórico da rotina')).toBeNull();
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('Outra rotina');
});

it('allows retrying a failed routine history read without losing the form', async () => {
  jest.mocked(listTasks).mockResolvedValueOnce([{ ...mockTask, seriesId: 'series', recurrenceRootId: 'root' }]);
  await openTask();
  jest.mocked(listTasks).mockRejectedValueOnce(new Error('history read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  expect(await screen.findByText('Não foi possível carregar o histórico da rotina. Tente novamente.')).toBeTruthy();
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('Revisar capítulo');
  jest.mocked(listTasks).mockResolvedValueOnce([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  expect(await screen.findByText('Sem ocorrências anteriores')).toBeTruthy();
});

it.each([false, true])('invalidates pending routine history after focus loss (failure: %s)', async (failure) => {
  jest.mocked(listTasks).mockResolvedValueOnce([{ ...mockTask, seriesId: 'series', recurrenceRootId: 'root' }]);
  await openTask();
  let finish!: (tasks: TaskWithSubject[]) => void;
  let fail!: (error: Error) => void;
  jest.mocked(listTasks).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ver histórico da rotina' }));
  await leaveSession('blur');
  await act(async () => { if (failure) fail(new Error('old history failure')); else finish([]); });
  expect(screen.queryByText('Histórico da rotina')).toBeNull();
  expect(screen.queryByText('Carregando histórico da rotina…')).toBeNull();
  expect(screen.queryByText('Não foi possível carregar o histórico da rotina. Tente novamente.')).toBeNull();
});

it('opens editing with title, description and cards visible while settings and composer stay collapsed', async () => {
  await openTask();
  expect(screen.getByText('1 atividade pendente')).toBeTruthy();
  expect(screen.getByLabelText('Título da atividade').props.value).toBe(mockTask.title);
  expect(screen.getByLabelText('Descrição da atividade').props.value).toBe(mockTask.description);
  expect(screen.getByRole('button', { name: 'Configurações da atividade' }).props.accessibilityState.expanded).toBe(false);
  expect(screen.queryByText('Disciplina (opcional)')).toBeNull();
  expect(screen.queryByLabelText('Nova anotação de andamento')).toBeNull();
  expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeTruthy();
});

it.each([false, true])('locks activity fields during a pending save and preserves their values on failure (%s)', async (failure) => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByLabelText('Título da atividade'), 'Título enviado');
  let finish!: (id: string) => void;
  let fail!: (error: Error) => void;
  jest.mocked(saveTask).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(screen.getByLabelText('Título da atividade').props.editable).toBe(false);
  expect(screen.getByLabelText('Descrição da atividade').props.editable).toBe(false);
  expect(screen.getByPlaceholderText('DD/MM/AAAA').props.editable).toBe(false);
  expect(screen.getByPlaceholderText('HH:MM').props.editable).toBe(false);
  for (const label of ['Disciplina (opcional)', 'Lembrete', 'Repetição', 'Escolher cor da atividade']) {
    expect(screen.getByRole('button', { name: label }).props.accessibilityState.disabled).toBe(true);
  }
  await fireEvent.changeText(screen.getByLabelText('Título da atividade'), 'Texto concorrente');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(saveTask).toHaveBeenCalledTimes(1);
  await act(async () => { if (failure) fail(new Error('write failure')); else finish('task'); });
  if (failure) {
    expect(screen.getByLabelText('Título da atividade').props.value).toBe('Título enviado');
    expect(screen.getByLabelText('Título da atividade').props.editable).toBe(true);
  } else expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull();
});

it.each(['denied', 'error'])('distinguishes reminder permission %s after saving the activity', async (result) => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('DD/MM/AAAA'), '15/12/2026');
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '0800');
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'No horário' }));
  if (result === 'denied') jest.mocked(requestReminderPermission).mockResolvedValueOnce('denied');
  else jest.mocked(requestReminderPermission).mockRejectedValueOnce(new Error('permission API failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(saveTask).toHaveBeenCalledTimes(1);
  expect(reconcileReminders).not.toHaveBeenCalled();
  expect(jest.mocked(Alert.alert).mock.calls.map((call) => call.slice(0, 2))).toContainEqual([result === 'denied' ? 'Notificações desativadas' : 'Não foi possível verificar as notificações', expect.stringContaining('A atividade foi salva')]);
  expect(jest.mocked(Alert.alert).mock.calls.some((call) => call[0] === 'Não foi possível salvar')).toBe(false);
  if (result === 'error') expect(jest.mocked(Alert.alert).mock.calls.some((call) => call[0] === 'Notificações desativadas')).toBe(false);
});

it('closes the editor and releases its controls while reminder scheduling is still pending', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '0800');
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'No horário' }));
  let finish!: (value: undefined) => void;
  jest.mocked(reconcileReminders).mockImplementationOnce(() => new Promise<undefined>((resolve) => { finish = resolve; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(saveTask).toHaveBeenCalledTimes(1);
  expect(reconcileReminders).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar atividade' }));
  expect(screen.getByRole('button', { name: 'Salvar atividade' })).toBeTruthy();
  await act(async () => finish(undefined));
});

it('locks recurrence days, end date and missed-occurrence policy while saving', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Repetição' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Dias da semana' }));
  let finish!: () => void;
  jest.mocked(saveRecurringTask).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(screen.getByRole('checkbox', { name: 'Dom' }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByLabelText('Repetir até (opcional)').props.editable).toBe(false);
  expect(screen.getByRole('button', { name: 'Se não concluir até o fim do dia' }).props.accessibilityState.disabled).toBe(true);
  await act(async () => { finish(); });
});

it('preserves changed settings when collapsing and saves them together with the title', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('DD/MM/AAAA'), '15/12/2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByLabelText('Título da atividade'), 'Revisão atualizada');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveTask).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({
    id: 'task', title: 'Revisão atualizada', dueDate: '2026-12-15',
  })));
});

it('does not report a saved activity as a failed save when refreshing the list fails', async () => {
  await openTask();
  jest.mocked(listTasks).mockRejectedValueOnce(new Error('falha na leitura'));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveTask).toHaveBeenCalled());
  await waitFor(() => expect(mockSyncNow).toHaveBeenCalled());
  expect(Alert.alert).not.toHaveBeenCalledWith('Não foi possível salvar', expect.anything());
});

it('saves a reminder with a date and time', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '09:30');
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  await fireEvent.press(screen.getByText('15 min antes'));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveTask).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ dueTime: '09:30', reminderMinutes: 15 })));
});

it('selects a date from another month and formats the time as digits are typed', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir calendário: Data' }));
  expect(screen.getByText('Dezembro 2026')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Próximo mês' }));
  await fireEvent.press(screen.getByRole('button', { name: '9 de Janeiro de 2027' }));
  expect(screen.getByPlaceholderText('DD/MM/AAAA').props.value).toBe('09/01/2027');
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '123');
  expect(screen.getByPlaceholderText('HH:MM').props.value).toBe('12:3');
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '12:34');
  expect(screen.getByPlaceholderText('HH:MM').props.value).toBe('12:34');
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '12:');
  expect(screen.getByPlaceholderText('HH:MM').props.value).toBe('12');
});

it('dismisses one selector before opening another', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Lembrete' }));
  expect(screen.getByRole('radio', { name: '15 min antes' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Fechar seleção' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Repetição' }));
  expect(screen.queryByRole('radio', { name: '15 min antes' })).toBeNull();
  expect(screen.getByRole('radio', { name: 'Diária' })).toBeTruthy();
});

it('opens the color palette with settings collapsed and saves the chosen color', async () => {
  await openTask();
  expect(screen.getByRole('button', { name: 'Configurações da atividade' }).props.accessibilityState.expanded).toBe(false);
  expect(screen.queryByLabelText('Cor blue')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher cor da atividade' }));
  await fireEvent.press(screen.getByLabelText('Cor blue'));
  expect(screen.queryByLabelText('Cor blue')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveTask).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ colorId: 'blue' })));
});

it('saves the selected recurrence and missed-occurrence behavior', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Repetição' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Diária' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Se não concluir até o fim do dia' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Marcar não concluída' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveRecurringTask).toHaveBeenCalledWith(mockDb, 'guest', expect.any(Object),
    expect.objectContaining({ frequency: 'daily', missedPolicy: 'close' }), 'only'));
});

it('keeps a note draft when toggling settings and still guards against closing without saving it', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Anotação em andamento');
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Anotação em andamento');
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(Alert.alert).toHaveBeenCalledWith('Descartar anotação não salva?', expect.any(String), expect.any(Array));
});

it.each(['current', 'blur', 'account', 'form'])('limits a draft-discard confirmation to its current form (%s)', async (exit) => {
  if (exit === 'form') jest.mocked(listTasks).mockResolvedValueOnce([mockTask, { ...mockTask, id: 'other', title: 'Outra atividade' }]);
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação' }));
  await fireEvent.changeText(screen.getByLabelText('Nova anotação de andamento'), 'Rascunho preservado');
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  const discard = jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress!;
  if (exit === 'blur' || exit === 'account') await leaveSession(exit);
  if (exit === 'account') await fireEvent.press(await screen.findByRole('button', { name: 'Editar atividade Revisar capítulo' }));
  if (exit === 'form') await fireEvent.press(screen.getByRole('button', { name: 'Editar atividade Outra atividade' }));
  await act(async () => { discard(); });
  if (exit === 'current') expect(screen.queryByLabelText('Título da atividade')).toBeNull();
  else {
    expect(screen.getByLabelText('Título da atividade').props.value).toBe(exit === 'form' ? 'Outra atividade' : mockTask.title);
    if (exit === 'blur') expect(screen.getByLabelText('Nova anotação de andamento').props.value).toBe('Rascunho preservado');
  }
});

it('keeps the settings initially visible when creating a new activity', async () => {
  await render(createElement(TasksScreen));
  await screen.findByText('Revisar capítulo');
  await fireEvent.press(screen.getByLabelText('Adicionar atividade'));
  expect(screen.getByRole('button', { name: 'Configurações da atividade' }).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Disciplina (opcional)')).toBeTruthy();
});
