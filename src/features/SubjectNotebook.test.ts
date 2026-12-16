import { createElement } from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SubjectsScreen from '@/app/(tabs)/subjects';
import HomeScreen from '@/app/(tabs)/index';
import SubjectScreen from '@/app/subjects/[id]';
import SubjectNoteScreen from '@/app/notes/[id]';
import { saveSubject } from '@/data/repositories';
import { deleteSubjectNote, saveSubjectNote } from '@/data/subjectNotes';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';
import { noteDocumentText } from '@/types/noteDocument';
import type { NoteBodyEditorProps } from '@/components/blocks/NoteBodyEditor';

const mockDb = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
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
jest.mock('@/components/blocks/NoteBodyEditor', () => ({
  __esModule: true,
  default: ({ initialDocument, editable, onDocumentChange }: NoteBodyEditorProps) => {
    const React = require('react');
    const { TextInput } = require('react-native');
    const { noteDocumentText, textNoteDocument } = require('@/types/noteDocument');
    const [text, setText] = React.useState(noteDocumentText(initialDocument));
    return React.createElement(TextInput, {
      accessibilityLabel: 'Conteúdo da anotação', value: text, editable,
      onChangeText: (value: string) => {
        setText(value);
        let id = 0;
        return onDocumentChange(textNoteDocument(value, () => String(++id)));
      },
    });
  },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, setParams: mockSetParams, canGoBack: () => true }),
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
  jest.mocked(saveSubjectNote).mockReset().mockResolvedValue('note-1');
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

it('autosaves a new class note after typing without a save button or leaving the editor', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Título da anotação');
  jest.useFakeTimers();
  try {
    await fireEvent.changeText(screen.getByLabelText('Título da anotação'), 'Aula de hoje');
    await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Primeira linha\n\n    exemplo');
    expect(screen.queryByRole('button', { name: 'Salvar anotação' })).toBeNull();
    await act(async () => { jest.advanceTimersByTime(699); });
    expect(saveSubjectNote).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(saveSubjectNote).toHaveBeenCalledTimes(1);
    expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', {
      id: undefined, subjectId: 'subject', title: 'Aula de hoje', document: expect.any(Object),
    });
    expect(noteDocumentText(jest.mocked(saveSubjectNote).mock.calls[0][2].document!)).toBe('Primeira linha\n\n    exemplo');
    expect(screen.queryByText('Salvo neste aparelho')).toBeNull();
    expect(mockPrevention.enabled).toBe(false);
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ id: 'note-1' });
  } finally { jest.useRealTimers(); }
});

it('flushes pending text before navigating back without asking to discard', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Texto sem título');
  const repeat = jest.fn();
  await act(async () => { mockPrevention.callback({ repeat }); });
  expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', {
    id: undefined, subjectId: 'subject', title: 'Sem título', document: expect.any(Object),
  });
  expect(mockDisablePrevention).toHaveBeenCalled();
  expect(repeat).toHaveBeenCalledTimes(1);
  expect(Alert.alert).not.toHaveBeenCalled();
});

it('retains an editable draft and blocks leaving on failure, then retries the latest text', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(saveSubjectNote).mockRejectedValueOnce(new Error('Falha de gravação local.'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Meu rascunho da aula');
  const repeat = jest.fn();
  await act(async () => { mockPrevention.callback({ repeat }); });
  expect(screen.getByRole('alert').props.children.join('')).toContain('Falha de gravação local.');
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe('Meu rascunho da aula');
  expect(screen.getByLabelText('Conteúdo da anotação').props.editable).toBe(true);
  expect(mockPrevention.enabled).toBe(true);
  expect(repeat).not.toHaveBeenCalled();
  expect(mockDisablePrevention).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar salvar novamente' }));
  expect(mockPrevention.enabled).toBe(false);
  await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Rascunho corrigido');
  await act(async () => { mockPrevention.callback({ repeat }); });
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', {
    id: 'note-1', subjectId: 'subject', title: 'Funções', document: expect.any(Object),
  });
  expect(noteDocumentText(jest.mocked(saveSubjectNote).mock.calls.at(-1)![2].document!)).toBe('Rascunho corrigido');
  expect(repeat).toHaveBeenCalled();
});

it('saves edits typed during an in-flight insert in order with the same note ID', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  let resolveInsert!: (id: string) => void;
  jest.mocked(saveSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { resolveInsert = resolve; }));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Título da anotação'), 'Aula');
  const repeat = jest.fn();
  await act(async () => { mockPrevention.callback({ repeat }); });
  expect(saveSubjectNote).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Texto durante a gravação');
  expect(screen.getByLabelText('Conteúdo da anotação').props.editable).toBe(true);
  expect(repeat).not.toHaveBeenCalled();
  await act(async () => { resolveInsert('created-id'); });
  expect(saveSubjectNote).toHaveBeenCalledTimes(2);
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', {
    id: 'created-id', subjectId: 'subject', title: 'Aula', document: expect.any(Object),
  });
  expect(noteDocumentText(jest.mocked(saveSubjectNote).mock.calls.at(-1)![2].document!)).toBe('Texto durante a gravação');
  expect(repeat).toHaveBeenCalledTimes(1);
  expect(mockPrevention.enabled).toBe(false);
});

it('does not create a note just from opening an empty new page', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Título da anotação');
  expect(mockPrevention.enabled).toBe(false);
  expect(screen.queryByText('Salvamento automático')).toBeNull();
  expect(saveSubjectNote).not.toHaveBeenCalled();
});

it('flushes text when the app goes to the background', async () => {
  const subscribe = jest.spyOn(AppState, 'addEventListener');
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Antes de sair do app');
  const listener = subscribe.mock.calls.find(([event]) => event === 'change')![1];
  await act(async () => { listener('background'); });
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', {
    id: 'note-1', subjectId: 'subject', title: 'Funções', document: expect.any(Object),
  });
  expect(noteDocumentText(jest.mocked(saveSubjectNote).mock.calls.at(-1)![2].document!)).toBe('Antes de sair do app');
});

it('waits for the current save before deleting a note', async () => {
  mockParams = { id: 'note-1' };
  let resolveSave!: (id: string) => void;
  jest.mocked(saveSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Última alteração');
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir anotação' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  expect(deleteSubjectNote).not.toHaveBeenCalled();
  await act(async () => { resolveSave('note-1'); });
  expect(deleteSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', 'note-1');
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(saveSubjectNote).toHaveBeenCalledTimes(1);
});
