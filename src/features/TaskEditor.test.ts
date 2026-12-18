import { createElement } from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import TasksScreen from '@/app/(tabs)/tasks';
import { saveTask } from '@/data/repositories';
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
// The palette's native animation runtime is outside these editor interaction tests.
jest.mock('@/components/ColorOptions', () => ({ ColorOptions: () => null }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: 'guest', isReady: true, syncStatus: 'idle', syncNow: mockSyncNow }),
}));
jest.mock('@/features/useTaskRefresh', () => ({
  useTaskRefresh: (reload: () => Promise<void>) => {
    require('react').useEffect(() => { void reload(); }, [reload]);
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

it('opens editing with title, description and cards visible while settings and composer stay collapsed', async () => {
  await openTask();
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

it('saves a reminder with a date and time', async () => {
  await openTask();
  await fireEvent.press(screen.getByRole('button', { name: 'Configurações da atividade' }));
  await fireEvent.changeText(screen.getByPlaceholderText('HH:MM'), '09:30');
  await fireEvent.press(screen.getByText('15 min antes'));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  await waitFor(() => expect(saveTask).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ dueTime: '09:30', reminderMinutes: 15 })));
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
