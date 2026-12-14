import { createElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SubjectsScreen from '@/app/(tabs)/subjects';
import HomeScreen from '@/app/(tabs)/index';
import SubjectScreen from '@/app/subjects/[id]';
import SubjectNoteScreen from '@/app/notes/[id]';
import { saveSubject } from '@/data/repositories';
import { saveSubjectNote } from '@/data/subjectNotes';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';

const mockDb = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDisablePrevention = jest.fn();
const mockSyncNow = jest.fn(async () => undefined);
let mockParams: { id: string; subjectId?: string } = { id: 'subject' };
let mockPrevention: { enabled: boolean; callback: (options: { repeat: () => void }) => void };
const mockSubject: SubjectWithSchedule = {
  id: 'subject', name: 'Matemática', teacher: 'Ana', kind: 'academic', archivedAt: null,
  colorId: 'blue', updatedAt: '2026-12-12T12:00:00.000Z', schedule: [],
};
const mockNotes: SubjectNote[] = [
  { id: 'note-1', subjectId: 'subject', title: 'Funções', content: 'Resumo sobre funções.',
    createdAt: '2026-12-12T12:00:00.000Z', updatedAt: '2026-12-12T12:00:00.000Z' },
  { id: 'note-2', subjectId: 'subject', title: 'Geometria', content: 'Exercícios de geometria.',
    createdAt: '2026-12-11T12:00:00.000Z', updatedAt: '2026-12-11T12:00:00.000Z' },
];

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('@/components/ColorOptions', () => ({ ColorOptions: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  usePreventRemove: (enabled: boolean, callback: (options: { repeat: () => void }) => void) => {
    mockPrevention = { enabled, callback };
    return mockDisablePrevention;
  },
}));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: 'guest', isReady: true, syncStatus: 'idle', syncNow: mockSyncNow }),
}));
jest.mock('@/features/useTaskRefresh', () => ({
  useTaskRefresh: (reload: () => Promise<void>) => require('react').useEffect(() => { void reload(); }, [reload]),
}));
jest.mock('@/data/recurringTasks', () => ({ refreshRecurringTasks: jest.fn(async () => undefined) }));
jest.mock('@/data/repositories', () => ({
  getSubject: jest.fn(async () => ({ ...mockSubject })), listSubjects: jest.fn(async () => [{ ...mockSubject }]),
  saveSubject: jest.fn(async () => 'subject'), saveScheduleSlot: jest.fn(), deleteScheduleSlot: jest.fn(), setSubjectArchived: jest.fn(),
  listTasks: jest.fn(async () => []),
  listDaySchedule: jest.fn(async () => [{ id: 'slot', subjectId: 'subject', subjectName: 'Matemática',
    subjectColorId: 'blue', startTime: '08:00', endTime: '09:00', teacher: 'Ana', room: null }]),
}));
jest.mock('@/data/subjectNotes', () => ({
  listSubjectNotes: jest.fn(async () => mockNotes.map((note) => ({ ...note }))),
  getSubjectNote: jest.fn(async () => ({ ...mockNotes[0] })),
  saveSubjectNote: jest.fn(async () => 'note-1'), deleteSubjectNote: jest.fn(async () => undefined),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: 'subject' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it('opens the notebook from the discipline card instead of opening the editor', async () => {
  await render(createElement(SubjectsScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir disciplina Matemática' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/subjects/[id]', params: { id: 'subject' } });
  expect(screen.queryByText('Editar disciplina')).toBeNull();
});

it('opens the same discipline page from a class on the Home screen', async () => {
  await render(createElement(HomeScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir disciplina Matemática' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/subjects/[id]', params: { id: 'subject' } });
});

it('lists and searches class notes and opens both existing and new pages with the correct subject', async () => {
  await render(createElement(SubjectScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir anotação Funções' }));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/notes/[id]', params: { id: 'note-1' } });
  await fireEvent.changeText(screen.getByLabelText('Buscar anotações'), 'funcoes');
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.queryByText('Geometria')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Nova anotação da disciplina' }));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/notes/[id]', params: { id: 'new', subjectId: 'subject' } });
});

it('edits discipline settings from the button at the top of its notebook', async () => {
  await render(createElement(SubjectScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Editar disciplina' }));
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Engenharia de Software'), 'Cálculo');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  await waitFor(() => expect(saveSubject).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ id: 'subject', name: 'Cálculo' })));
});

it('saves a new class note with its title and exact text, then returns to the notebook', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Título da anotação'), 'Aula de hoje');
  await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Primeira linha\n\n    exemplo');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar anotação' }));
  await waitFor(() => expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', {
    id: undefined, subjectId: 'subject', title: 'Aula de hoje', content: 'Primeira linha\n\n    exemplo',
  }));
  expect(mockBack).toHaveBeenCalled();
  expect(mockDisablePrevention).toHaveBeenCalled();
});

it('retains the class-note draft on a save failure and guards navigation until explicitly discarded', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(saveSubjectNote).mockRejectedValueOnce(new Error('Falha de gravação local.'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Meu rascunho da aula');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar anotação' }));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Não foi possível salvar', 'Falha de gravação local.'));
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe('Meu rascunho da aula');
  expect(mockPrevention.enabled).toBe(true);
  expect(mockBack).not.toHaveBeenCalled();
  const repeat = jest.fn();
  await act(async () => { mockPrevention.callback({ repeat }); });
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
  expect(buttons[0].text).toBe('Continuar escrevendo');
  await act(async () => { buttons[1].onPress?.(); });
  expect(repeat).toHaveBeenCalled();
});
