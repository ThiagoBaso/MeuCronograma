import { createElement } from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import TasksScreen from '@/app/(tabs)/tasks';
import { listTasks, saveTask } from '@/data/repositories';
import { saveRecurringTask } from '@/data/recurringTasks';
import type { TaskWithSubject } from '@/types/domain';

const mockDb = {};
const mockSyncNow = jest.fn(async () => undefined);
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
  useAuth: () => ({ ownerId: 'guest', isReady: true, syncStatus: 'idle', syncNow: mockSyncNow }),
}));
jest.mock('@/features/useTaskRefresh', () => ({
  useTaskRefresh: (reload: (isCurrent: () => boolean) => Promise<void>) => {
    require('react').useEffect(() => { void reload(() => true); }, [reload]);
    return { loaded: true, error: false, retry: () => reload(() => true).catch(() => undefined), reset: () => undefined };
  },
}));
jest.mock('@/data/repositories', () => ({
  listTasks: jest.fn(async () => [{ ...mockTask }]), listSubjects: jest.fn(async () => []),
  saveTask: jest.fn(async () => 'task'), setTaskCompleted: jest.fn(async () => undefined), deleteTask: jest.fn(async () => undefined),
}));
jest.mock('@/data/recurringTasks', () => ({
  refreshRecurringTasks: jest.fn(async () => undefined), saveRecurringTask: jest.fn(async () => undefined),
  stopRecurringTask: jest.fn(async () => undefined),
}));
jest.mock('@/data/taskNotes', () => ({
  listTaskNotes: jest.fn(async () => [{ id: 'note', taskId: 'task', text: 'Já revisei a primeira parte.',
    createdAt: '2026-12-12T12:00:00.000Z', updatedAt: '2026-12-12T12:00:00.000Z' }]),
  listRoutineNotes: jest.fn(async () => []), saveTaskNote: jest.fn(async () => 'note'), deleteTaskNote: jest.fn(async () => undefined),
}));

beforeEach(() => { jest.clearAllMocks(); jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());

async function openTask() {
  await render(createElement(TasksScreen));
  await fireEvent.press(await screen.findByText('Revisar capítulo'));
  await screen.findByText('Já revisei a primeira parte.');
}

it('offers contextual creation only in the empty pending list and opens the existing form', async () => {
  jest.mocked(listTasks).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  await render(createElement(TasksScreen));
  await screen.findByText('0 atividades pendentes');
  await fireEvent.press(screen.getByRole('button', { name: 'Criar atividade' }));
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Salvar atividade' })).toBeTruthy();
  await fireEvent.press(screen.getByText('Voltar'));
  await fireEvent.press(screen.getByText('Ver histórico'));
  await screen.findByText('Nenhuma atividade no histórico');
  expect(screen.queryByRole('button', { name: 'Criar atividade' })).toBeNull();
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

it('keeps the color palette closed until requested and saves the chosen color', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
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
  await fireEvent.press(screen.getByText('Voltar'));
  expect(Alert.alert).toHaveBeenCalledWith('Descartar anotação não salva?', expect.any(String), expect.any(Array));
});

it('keeps the settings initially visible when creating a new activity', async () => {
  await render(createElement(TasksScreen));
  await screen.findByText('Revisar capítulo');
  await fireEvent.press(screen.getByLabelText('Adicionar atividade'));
  expect(screen.getByRole('button', { name: 'Configurações da atividade' }).props.accessibilityState.expanded).toBe(true);
  expect(screen.getByText('Disciplina (opcional)')).toBeTruthy();
});
