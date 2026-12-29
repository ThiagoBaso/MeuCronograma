import { createElement } from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SubjectsScreen from '@/app/(tabs)/subjects';
import HomeScreen from '@/app/(tabs)/index';
import SubjectScreen from '@/app/subjects/[id]';
import SubjectNoteScreen from '@/app/notes/[id]';
import NotebooksScreen from '@/app/notebooks';
import NoteTrashScreen from '@/app/note-trash';
import { NoteHistoryModal } from '@/components/NoteHistoryModal';
import { NoteImportAction } from '@/components/NoteImportAction';
import { deleteArchivedSubject, getSubject, listDaySchedule, listSubjects, listTasks, saveSubjectWithSchedule, saveTask, setTaskCompleted } from '@/data/repositories';
import { listTaskNotes } from '@/data/taskNotes';
import { listLabels, noteIdsForLabel, listSubjectNoteLabels } from '@/data/noteLabels';
import { appendIncomingNoteReference, deleteSubjectNote, getSubjectNote, listSubjectNotes, saveSubjectNote, listNotebookNotes, listTrashedNotes, restoreTrashedNote, setSubjectNoteFavorite, listNoteLinkTargets } from '@/data/subjectNotes';
import { checkpointSubjectNote, getNoteVersion, listNoteVersions, restoreNoteVersion, type NoteVersionDocument } from '@/data/noteVersions';
import { exportNotePdf, importNotePackage, inspectNotePackage } from '@/features/noteShareService';
import { localDateKey } from '@/data/time';
import { readNoteDraft, writeNoteDraft } from '@/data/noteDrafts';
import type { SubjectNote, SubjectWithSchedule, TaskWithSubject } from '@/types/domain';
import { noteDocumentText, textNoteDocument } from '@/types/noteDocument';
import type { NoteBodyEditorProps } from '@/components/blocks/NoteBodyEditor';

const mockDb = {};
jest.mock('@/data/noteDrafts', () => ({
  noteDraftKey: jest.requireActual('@/data/noteDrafts').noteDraftKey,
  readNoteDraft: jest.fn(async () => null),
  writeNoteDraft: jest.fn(async () => undefined),
}));
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
const mockDisablePrevention = jest.fn();
const mockSyncNow = jest.fn(async () => undefined);
let mockOwnerId = 'guest';
let mockSyncStatus = 'idle';
const mockFocusCleanups = new Set<() => void>();
function mockBlurEditor() {
  for (const cleanup of mockFocusCleanups) cleanup();
}
let mockParams: { id: string; subjectId?: string } = { id: 'subject' };
let mockPrevention: { enabled: boolean; callback: (options: { repeat: () => void }) => void };
const mockSubject: SubjectWithSchedule = {
  id: 'subject', name: 'Matemática', teacher: 'Ana', kind: 'academic', archivedAt: null,
  colorId: 'blue', updatedAt: '2026-12-12T12:00:00.000Z', schedule: [],
};
const mockSchedule: Awaited<ReturnType<typeof listDaySchedule>> = [{ id: 'slot', subjectId: 'subject', subjectName: 'Matemática',
  subjectColorId: 'blue', startTime: '08:00', endTime: '09:00', teacher: 'Ana', room: null,
  weekday: 1, updatedAt: mockSubject.updatedAt }];
const mockNotes: SubjectNote[] = [
  { id: 'note-1', subjectId: 'subject', title: 'Funções', content: 'Resumo sobre funções.',
    createdAt: '2026-12-12T12:00:00.000Z', updatedAt: '2026-12-12T12:00:00.000Z' },
  { id: 'note-2', subjectId: 'subject', title: 'Geometria', content: 'Exercícios de geometria.',
    createdAt: '2026-12-11T12:00:00.000Z', updatedAt: '2026-12-11T12:00:00.000Z' },
];
const mockVersion: NoteVersionDocument = {
  id: 'version-1', noteId: 'note-1', title: 'Funções anteriores', content: 'Conteúdo anterior',
  document: textNoteDocument('Conteúdo anterior', () => 'snapshot'),
  createdAt: '2026-12-11T12:00:00.000Z', noteUpdatedAt: '2026-12-11T12:00:00.000Z', kind: 'automatic',
};

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('@/components/ColorOptions', () => ({ ColorOptions: () => null }));
jest.mock('@/data/noteLabels', () => ({ listLabels: jest.fn(async () => []), listSubjectNoteLabels: jest.fn(async () => []), noteIdsForLabel: jest.fn(async () => []), saveLabel: jest.fn(), deleteLabel: jest.fn(), setNoteLabel: jest.fn() }));
jest.mock('@/components/blocks/NoteBodyEditor', () => ({
  __esModule: true,
  default: ({ initialDocument, editable, onDocumentChange, title, onTitleChange, onCreateBacklink, labels }: NoteBodyEditorProps) => {
    const React = require('react');
    const { Pressable, Text, TextInput } = require('react-native');
    const { noteDocumentText, textNoteDocument } = require('@/types/noteDocument');
    const [text, setText] = React.useState(noteDocumentText(initialDocument));
    return React.createElement(React.Fragment, null, React.createElement(Text, { accessibilityLabel: 'Etiquetas exibidas no editor' }, labels?.join(', ') ?? ''), onTitleChange && React.createElement(TextInput, { accessibilityLabel: 'Título da anotação', value: title, onChangeText: onTitleChange }), onCreateBacklink && React.createElement(Pressable, { accessibilityRole: 'button', accessibilityLabel: 'Referenciar em Geometria', onPress: () => onCreateBacklink('note-2') }, React.createElement(Text, null, 'Referenciar em Geometria')), React.createElement(TextInput, {
      accessibilityLabel: 'Conteúdo da anotação', value: text, editable,
      onChangeText: (value: string) => {
        setText(value);
        let id = 0;
        return onDocumentChange(textNoteDocument(value, () => String(++id)));
      },
    }));
  },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => (() => void) | void) => require('react').useEffect(() => {
    const cleanup = effect();
    if (!cleanup) return;
    mockFocusCleanups.add(cleanup);
    return () => { if (mockFocusCleanups.delete(cleanup)) cleanup(); };
  }, [effect]),
  Stack: { Screen: ({ options }: { options: { header?: () => unknown; headerRight?: () => unknown } }) => options.header?.() ?? options.headerRight?.() ?? null },
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, setParams: mockSetParams, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  usePreventRemove: (enabled: boolean, callback: (options: { repeat: () => void }) => void) => {
    mockPrevention = { enabled, callback };
    return mockDisablePrevention;
  },
}));
jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ ownerId: mockOwnerId, isGuest: mockOwnerId === 'guest', isReady: true, syncStatus: mockSyncStatus, syncNow: mockSyncNow }),
}));
jest.mock('@/features/noteShareService', () => ({ createNotePackage: jest.fn(), exportNotePdf: jest.fn(), inspectNotePackage: jest.fn(), importNotePackage: jest.fn() }));
jest.mock('@/data/recurringTasks', () => ({ refreshRecurringTasks: jest.fn(async () => undefined) }));
jest.mock('@/data/taskNotes', () => ({ listTaskNotes: jest.fn(async () => []), listRoutineNotes: jest.fn(async () => []) }));
jest.mock('@/features/reminders', () => ({ requestReminderPermission: jest.fn(), requestExactReminderPermission: jest.fn(), reconcileReminders: jest.fn(async () => undefined) }));
jest.mock('@/data/repositories', () => ({
  getSubject: jest.fn(async () => ({ ...mockSubject })), listSubjects: jest.fn(async () => [{ ...mockSubject }]),
  saveSubjectWithSchedule: jest.fn(async () => 'subject'), saveScheduleSlot: jest.fn(), deleteScheduleSlot: jest.fn(), setSubjectArchived: jest.fn(),
  deleteArchivedSubject: jest.fn(async () => undefined),
  listTasks: jest.fn(async () => []),
  saveTask: jest.fn(async () => 'task'),
  setTaskCompleted: jest.fn(async () => undefined),
  listDaySchedule: jest.fn(async () => mockSchedule),
}));
jest.mock('@/data/subjectNotes', () => ({
  listSubjectNotes: jest.fn(async () => mockNotes.map((note) => ({ ...note }))),
  listNoteLinkTargets: jest.fn(async () => []),
  listNoteBacklinks: jest.fn(async () => []),
  setSubjectNoteFavorite: jest.fn(async () => undefined),
  appendIncomingNoteReference: jest.fn(async () => true),
  listNotebookNotes: jest.fn(async () => []),
  listTrashedNotes: jest.fn(async () => []),
  restoreTrashedNote: jest.fn(async () => undefined),
  filterNotebookNotes: jest.requireActual('@/data/subjectNotes').filterNotebookNotes,
  noteAncestors: jest.requireActual('@/data/subjectNotes').noteAncestors,
  noteChildren: jest.requireActual('@/data/subjectNotes').noteChildren,
  getSubjectNote: jest.fn(async () => ({ ...mockNotes[0] })),
  saveSubjectNote: jest.fn(async () => 'note-1'), deleteSubjectNote: jest.fn(async () => undefined),
}));
jest.mock('@/data/noteVersions', () => ({
  listNoteVersions: jest.fn(async () => [mockVersion]),
  getNoteVersion: jest.fn(async () => mockVersion),
  checkpointSubjectNote: jest.fn(async () => true),
  restoreNoteVersion: jest.fn(async () => mockVersion),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockOwnerId = 'guest'; mockSyncStatus = 'idle';
  jest.mocked(getSubject).mockReset().mockResolvedValue({ ...mockSubject });
  jest.mocked(listSubjectNotes).mockReset().mockResolvedValue(mockNotes.map((note) => ({ ...note })));
  jest.mocked(listSubjectNoteLabels).mockReset().mockResolvedValue([]);
  jest.mocked(listTrashedNotes).mockReset().mockResolvedValue([]);
  jest.mocked(listLabels).mockReset().mockResolvedValue([]);
  jest.mocked(noteIdsForLabel).mockReset().mockResolvedValue([]);
  jest.mocked(listSubjects).mockReset().mockResolvedValue([{ ...mockSubject }]);
  jest.mocked(deleteArchivedSubject).mockReset().mockResolvedValue(undefined);
  jest.mocked(listDaySchedule).mockReset().mockResolvedValue(mockSchedule);
  jest.mocked(listTasks).mockReset().mockResolvedValue([]);
  jest.mocked(listNoteVersions).mockReset().mockResolvedValue([mockVersion]);
  jest.mocked(appendIncomingNoteReference).mockReset().mockResolvedValue(true);
  jest.mocked(saveSubjectNote).mockReset().mockResolvedValue('note-1');
  jest.mocked(restoreNoteVersion).mockReset().mockResolvedValue(mockVersion);
  jest.mocked(restoreTrashedNote).mockReset().mockResolvedValue(undefined);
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

it('shows weekly times on everyday discipline cards without exposing their former teacher', async () => {
  jest.mocked(listSubjects).mockResolvedValueOnce([{
    ...mockSubject, kind: 'everyday', name: 'Treino',
    schedule: [{ id: 'slot', subjectId: mockSubject.id, weekday: 1, startTime: '07:00', endTime: '08:00', room: null, updatedAt: mockSubject.updatedAt }],
  }]);
  await render(createElement(SubjectsScreen));
  expect(await screen.findByRole('button', { name: 'Abrir disciplina Treino' })).toBeEnabled();
  expect(screen.getByText('Seg • 07:00')).toBeTruthy();
  expect(screen.queryByText('Prof. Ana')).toBeNull();
});

it('offers removal only in archived disciplines and requires a single confirmed request', async () => {
  jest.mocked(listSubjects).mockResolvedValueOnce([mockSubject])
    .mockResolvedValueOnce([{ ...mockSubject, archivedAt: mockSubject.updatedAt }]).mockResolvedValueOnce([]);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  jest.mocked(deleteArchivedSubject).mockReturnValueOnce(pending);
  await render(createElement(SubjectsScreen));
  await screen.findByRole('button', { name: 'Abrir disciplina Matemática' });
  const label = 'Excluir disciplina Matemática';
  expect(screen.queryByRole('button', { name: label })).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Ver arquivadas' }));
  const remove = await screen.findByRole('button', { name: label });
  await fireEvent.press(remove);
  expect(deleteArchivedSubject).not.toHaveBeenCalled();
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toContain('horários, atividades e anotações');
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
  await act(async () => { buttons[0].onPress?.(); buttons[1].onPress?.(); });
  expect(deleteArchivedSubject).not.toHaveBeenCalled();

  await fireEvent.press(remove);
  const confirm = jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress!;
  await act(async () => { confirm(); confirm(); });
  expect(deleteArchivedSubject).toHaveBeenCalledTimes(1);
  expect(deleteArchivedSubject).toHaveBeenCalledWith(mockDb, 'guest', mockSubject.id);
  expect(screen.getByRole('button', { name: label, busy: true })).toBeDisabled();
  await act(async () => { finish(); });
  expect(await screen.findByText('Nenhuma disciplina arquivada')).toBeTruthy();
  expect(mockSyncNow).toHaveBeenCalledTimes(1);
});

it('offers creation in the empty active disciplines list without changing the archived empty state', async () => {
  jest.mocked(listSubjects).mockResolvedValue([]);
  await render(createElement(SubjectsScreen));
  await screen.findByText('Sua rotina começa aqui');
  expect(screen.queryByText('Criar disciplina')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar disciplina' }));
  expect(screen.getByText('Adicionar disciplina')).toBeTruthy();
  await fireEvent.press(screen.getByText('Cancelar'));
  await fireEvent.press(screen.getByText('Ver arquivadas'));
  expect(await screen.findByText('Nenhuma disciplina arquivada')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Adicionar disciplina' })).toBeNull();
});

it('announces a separate discipline read error and disables retry until the read ends', async () => {
  let resolveRetry!: (subjects: SubjectWithSchedule[]) => void;
  const pending = new Promise<SubjectWithSchedule[]>((resolve) => { resolveRetry = resolve; });
  const read = jest.mocked(listSubjects);
  read.mockRejectedValueOnce(new Error('falha')).mockReturnValueOnce(pending);

  await render(createElement(SubjectsScreen));
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('Não foi possível carregar as disciplinas.');
  expect(error).toHaveProp('accessibilityLiveRegion', 'assertive');
  expect(screen.queryByText('Sua rotina começa aqui')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(read).toHaveBeenCalledTimes(2);

  await act(async () => { resolveRetry([mockSubject]); });
  expect(screen.getByRole('button', { name: 'Abrir disciplina Matemática' })).toBeEnabled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps disciplines available while a background refresh is in progress or fails', async () => {
  let rejectRefresh!: (reason: Error) => void;
  const pending = new Promise<SubjectWithSchedule[]>((_resolve, reject) => { rejectRefresh = reject; });
  const read = jest.mocked(listSubjects);
  read.mockResolvedValueOnce([mockSubject]).mockReturnValueOnce(pending);

  await render(createElement(SubjectsScreen));
  await screen.findByRole('button', { name: 'Abrir disciplina Matemática' });
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectsScreen));
  expect(screen.getByText('Atualizando disciplinas…')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(screen.getByRole('button', { name: 'Abrir disciplina Matemática' })).toBeEnabled();

  await act(async () => { rejectRefresh(new Error('falha')); });
  expect(screen.queryByText('Atualizando disciplinas…')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível atualizar as disciplinas.');
  expect(screen.getByRole('button', { name: 'Abrir disciplina Matemática' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
});

it('closes the previous discipline creation form when the account changes', async () => {
  await render(createElement(SubjectsScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Adicionar disciplina' }));
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Engenharia de Software'), 'Rascunho da conta anterior');
  mockOwnerId = 'other';
  await screen.rerender(createElement(SubjectsScreen));
  expect(screen.queryByPlaceholderText('Ex.: Engenharia de Software')).toBeNull();
  expect(screen.queryByText('Rascunho da conta anterior')).toBeNull();
});

it('opens the same discipline page from a class on the Home screen', async () => {
  await render(createElement(HomeScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir disciplina Matemática' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/subjects/[id]', params: { id: 'subject' } });
});

it('asks before completing on Home, keeps completed tasks last and opens the exact activity over Home', async () => {
  const dueDate = localDateKey(new Date());
  const first = { id: 'first', title: 'Primeira tarefa', dueDate, colorId: 'blue', subjectName: 'Matemática', status: 'pending', completed: false } as TaskWithSubject;
  const next = { ...first, id: 'next', title: 'Outra tarefa' };
  const done = { ...first, id: 'done', title: 'Já concluída', status: 'completed', completed: true } as TaskWithSubject;
  jest.mocked(listTasks).mockResolvedValue([first, next, done]);
  await render(createElement(HomeScreen));
  expect(await screen.findByRole('checkbox', { name: 'Reabrir Já concluída' })).toBeChecked();
  await fireEvent(await screen.findByRole('checkbox', { name: 'Concluir Primeira tarefa' }), 'valueChange', true);
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Concluir atividade?');
  expect(setTaskCompleted).not.toHaveBeenCalled();
  await act(async () => buttons?.[0].onPress?.());
  expect(setTaskCompleted).not.toHaveBeenCalled();
  await fireEvent(screen.getByRole('checkbox', { name: 'Concluir Primeira tarefa' }), 'valueChange', true);
  jest.mocked(listTasks).mockResolvedValue([{ ...first, status: 'completed', completed: true }, next, done]);
  const confirm = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.[1].onPress;
  await act(async () => { confirm?.(); confirm?.(); });
  expect(setTaskCompleted).toHaveBeenCalledTimes(1);
  expect(setTaskCompleted).toHaveBeenCalledWith(mockDb, 'guest', 'first', true);
  expect(screen.getByText('Primeira tarefa')).toHaveStyle({ textDecorationLine: 'line-through' });
  expect(screen.getAllByText('Concluída')).toHaveLength(2);
  expect(screen.getAllByRole('checkbox').map((checkbox) => checkbox.props.accessibilityLabel)).toEqual(['Concluir Outra tarefa', 'Reabrir Primeira tarefa', 'Reabrir Já concluída']);
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir atividade Primeira tarefa' }));
  expect(screen.getByLabelText('Título da atividade').props.value).toBe('Primeira tarefa');
  expect(listTaskNotes).toHaveBeenCalledWith(mockDb, 'guest', 'first');
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
  expect(screen.queryByText('Editar atividade')).toBeNull();
  expect(screen.getByRole('button', { name: 'Abrir atividade Primeira tarefa' })).toBeTruthy();
});

it('updates the selected day on Home after saving in its editor', async () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const task = { id: 'scheduled', title: 'Tarefa do dia seguinte', dueDate: localDateKey(tomorrow), colorId: 'blue',
    subjectName: 'Matemática', status: 'pending', completed: false } as TaskWithSubject;
  jest.mocked(listTasks).mockResolvedValue([task]);
  await render(createElement(HomeScreen));
  await fireEvent.press(screen.getByLabelText('Próximo dia'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir atividade Tarefa do dia seguinte' }));
  await fireEvent.changeText(screen.getByLabelText('Título da atividade'), 'Tarefa atualizada');
  jest.mocked(listTasks).mockResolvedValue([{ ...task, title: 'Tarefa atualizada' }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(saveTask).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ id: task.id, dueDate: task.dueDate, title: 'Tarefa atualizada' }));
  expect(await screen.findByRole('button', { name: 'Abrir atividade Tarefa atualizada' })).toBeTruthy();
  expect(screen.getByText('Atividades do dia')).toBeTruthy();
  expect(screen.queryByText('Editar atividade')).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
});

it('announces a home read failure separately and keeps its retry busy until the read finishes', async () => {
  let finish!: (schedule: typeof mockSchedule) => void;
  const pending = new Promise<typeof mockSchedule>((resolve) => { finish = resolve; });
  const read = jest.mocked(listDaySchedule);
  read.mockRejectedValueOnce(new Error('falha')).mockReturnValueOnce(pending);

  await render(createElement(HomeScreen));
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('Não foi possível carregar a rotina deste dia.');
  expect(error).toHaveProp('accessibilityLiveRegion', 'assertive');
  expect(screen.queryByText('Sem horários neste dia')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(read).toHaveBeenCalledTimes(2);

  await act(async () => { finish(mockSchedule); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'Abrir disciplina Matemática' })).toBeEnabled();
});

it('keeps the current routine visible during refresh and ignores its late results after changing the day', async () => {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const task: TaskWithSubject = {
    id: 'task', subjectId: 'subject', title: 'Exercícios de hoje', description: '', dueDate: localDateKey(today),
    dueTime: null, reminderMinutes: null, colorId: 'blue', completed: false, completedAt: null,
    seriesId: null, recurrenceRootId: null, occurrenceDate: null, isOverride: false, missedPolicy: 'carry',
    updatedAt: today.toISOString(), subjectName: 'Matemática', subjectColorId: 'blue', subjectArchivedAt: null,
    status: 'pending', recurrence: null,
  };
  jest.mocked(listTasks).mockResolvedValue([task, { ...task, id: 'tomorrow', title: 'Exercícios de amanhã', dueDate: localDateKey(tomorrow) }]);
  let finishOld!: (schedule: typeof mockSchedule) => void;
  const pending = new Promise<typeof mockSchedule>((resolve) => { finishOld = resolve; });
  jest.mocked(listDaySchedule).mockResolvedValueOnce(mockSchedule)
    .mockReturnValueOnce(pending).mockResolvedValueOnce([{ ...mockSchedule[0], subjectName: 'História' }]);

  await render(createElement(HomeScreen));
  await screen.findByText('Exercícios de hoje');
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(HomeScreen));
  expect(screen.getByText('Atualizando rotina…')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(screen.getByRole('button', { name: 'Abrir disciplina Matemática' })).toBeEnabled();
  expect(screen.getByText('Exercícios de hoje')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Próximo dia'));
  await screen.findByText('Exercícios de amanhã');
  await act(async () => { finishOld(mockSchedule); });
  expect(screen.getByRole('button', { name: 'Abrir disciplina História' })).toBeEnabled();
  expect(screen.queryByText('Exercícios de hoje')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Abrir disciplina Matemática' })).toBeNull();
  expect(screen.queryByText('Atualizando rotina…')).toBeNull();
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

it('searches note labels accent-insensitively and combines the label filter with text', async () => {
  jest.mocked(listSubjectNoteLabels).mockResolvedValueOnce([{ noteId: 'note-1', id: 'label-1', name: 'Revisão' }, { noteId: 'note-2', id: 'label-2', name: 'Prova' }]);
  await render(createElement(SubjectScreen));
  await screen.findByText('Funções');
  await fireEvent.changeText(screen.getByLabelText('Buscar anotações'), 'revisao');
  expect(screen.getByText('Funções')).toBeTruthy(); expect(screen.queryByText('Geometria')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Buscar anotações'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Filtrar por etiqueta' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Prova' }));
  expect(screen.getByText('Geometria')).toBeTruthy(); expect(screen.queryByText('Funções')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Buscar anotações'), 'funcoes');
  expect(screen.getByText('Nenhuma anotação encontrada')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Limpar busca e filtros' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Buscar anotações'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Limpar filtro de etiqueta' }));
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.getByText('Geometria')).toBeTruthy();
  expect(screen.getByLabelText('Buscar anotações').props.value).toBe('');
});

it('edits discipline settings from the button at the top of its notebook', async () => {
  await render(createElement(SubjectScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Editar disciplina' }));
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Engenharia de Software'), 'Cálculo');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  await waitFor(() => expect(saveSubjectWithSchedule).toHaveBeenCalledWith(mockDb, 'guest', expect.objectContaining({ id: 'subject', name: 'Cálculo' }), expect.any(Array), expect.any(Array)));
});

it('searches all notebooks by accentless content and filters favorites before opening the matching note', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValueOnce([
    { ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, favoritedAt: '2026-12-16' },
    { ...mockNotes[1], subjectName: 'Matemática', subjectArchivedAt: null },
  ]);
  await render(createElement(NotebooksScreen));
  await screen.findByText('Geometria');
  await fireEvent.changeText(screen.getByLabelText('Buscar em todas as anotações'), 'funcoes');
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.queryByText('Geometria')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Buscar em todas as anotações'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Favoritas' }));
  expect(screen.queryByText('Geometria')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir anotação Funções de Matemática' }));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/notes/[id]', params: { id: 'note-1' } });
});

it('opens a separately recovered copy before mounting the editor', async () => {
  const document = textNoteDocument('Texto recuperado', () => 'p');
  jest.mocked(readNoteDraft).mockResolvedValueOnce({ key: 'journal', value: 'snapshot', title: 'Rascunho', document });
  await render(createElement(SubjectNoteScreen));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/notes/[id]', params: { id: 'note-1' } }));
  expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', {
    subjectId: 'subject', title: 'Rascunho (rascunho recuperado)', document,
    recovery: { key: 'journal', value: 'snapshot', copy: true },
  });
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
    expect(writeNoteDraft).toHaveBeenLastCalledWith(mockDb, expect.stringContaining('note-draft:'), expect.stringContaining('Primeira linha'));
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(saveSubjectNote).toHaveBeenCalledTimes(1);
    expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', { recovery: expect.any(Object),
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
  expect(saveSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', { recovery: expect.any(Object),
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
  expect(screen.getByRole('alert').props.children.join('')).toContain('Não foi possível salvar.');
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe('Meu rascunho da aula');
  expect(screen.getByLabelText('Conteúdo da anotação').props.editable).toBe(true);
  expect(mockPrevention.enabled).toBe(true);
  expect(repeat).not.toHaveBeenCalled();
  expect(mockDisablePrevention).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar salvar novamente' }));
  expect(mockPrevention.enabled).toBe(false);
  await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Rascunho corrigido');
  await act(async () => { mockPrevention.callback({ repeat }); });
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', { recovery: expect.any(Object),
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
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', { recovery: expect.any(Object),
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

it('saves a new parent before opening its child and prevents creating a child after a save failure', async () => {
  mockParams = { id: 'new', subjectId: 'subject' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Título da anotação'), 'Genética');
  jest.mocked(saveSubjectNote).mockRejectedValueOnce(new Error('Sem espaço.'));
  await fireEvent.press(screen.getByRole('button', { name: 'Nova subpágina' }));
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Título da anotação').props.value).toBe('Genética');
  await fireEvent.press(screen.getByRole('button', { name: 'Nova subpágina' }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/notes/[id]', params: { id: 'new', subjectId: 'subject', parentId: 'note-1' },
  });
});

it('flushes text when the app goes to the background', async () => {
  const subscribe = jest.spyOn(AppState, 'addEventListener');
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Antes de sair do app');
  const listener = subscribe.mock.calls.find(([event]) => event === 'change')![1];
  await act(async () => { listener('background'); });
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', { recovery: expect.any(Object),
    id: 'note-1', subjectId: 'subject', title: 'Funções', document: expect.any(Object),
  });
  expect(noteDocumentText(jest.mocked(saveSubjectNote).mock.calls.at(-1)![2].document!)).toBe('Antes de sair do app');
});

it('offers sharing from the note menu and saves changes before exporting a PDF with subpages', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Última edição');
  await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Compartilhar anotação' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: '☐  Incluir subpáginas' }));
  await fireEvent.press(screen.getByRole('button', { name: /Enviar como PDF/ }));
  await waitFor(() => expect(exportNotePdf).toHaveBeenCalledWith(mockDb, 'guest', 'note-1', true, expect.anything(), expect.any(Function)));
  expect(saveSubjectNote).toHaveBeenCalled();
});

it('lets the recipient inspect a shared file and import it into the open discipline', async () => {
  const archive = { data: { tables: { subject_notes: [{ id: 'old', title: 'Recebida', parent_note_id: null }] }, attachments: [] }, dispose: jest.fn(async () => undefined) };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  jest.mocked(importNotePackage).mockResolvedValueOnce('nova-nota');
  mockParams = { id: 'subject' };
  await render(createElement(SubjectScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Importar anotação' }));
  expect(await screen.findByText('Recebida')).toBeTruthy();
  expect(screen.getByText('1 página · 0 anexos')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  await waitFor(() => expect(importNotePackage).toHaveBeenCalledWith(mockDb, 'guest', 'subject', archive, expect.any(Function)));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/notes/[id]', params: { id: 'nova-nota' } });
  expect(archive.dispose).toHaveBeenCalled();
});

it.each([[1, 1, '1 página · 1 anexo'], [2, 2, '2 páginas · 2 anexos']])('uses natural page and attachment counts in the import preview (%s, %s)', async (pages, attachments, expected) => {
  const archive = { data: { tables: { subject_notes: Array.from({ length: Number(pages) }, (_, index) => ({ id: String(index), title: 'Recebida', parent_note_id: index ? '0' : null })) }, attachments: Array(Number(attachments)).fill({}) }, dispose: jest.fn(async () => undefined) };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  await render(createElement(NoteImportAction, { db: mockDb as never, ownerId: 'guest', subjectId: 'subject', disabled: false, onImported: jest.fn() }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar anotação' }));
  expect(await screen.findByText(String(expected))).toBeTruthy();
});

it('preserves the accessible import action while busy and blocks repeated submission', async () => {
  const archive = { data: { tables: { subject_notes: [{ id: 'old', title: 'Recebida', parent_note_id: null }] }, attachments: [] }, dispose: jest.fn(async () => undefined) };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  let finish!: (id: string) => void;
  jest.mocked(importNotePackage).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const onImported = jest.fn();
  await render(createElement(NoteImportAction, { db: mockDb as never, ownerId: 'guest', subjectId: 'subject', disabled: false, onImported }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  expect(screen.getByRole('button', { name: 'Importar cópia' }).props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect(screen.getByText('Importando…')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  expect(importNotePackage).toHaveBeenCalledTimes(1);
  await act(async () => { finish('new'); });
  expect(onImported).toHaveBeenCalledWith('new');
});

it('explains a known attachment verification failure during import and keeps the preview available', async () => {
  const archive = { data: { tables: { subject_notes: [{ id: 'old', title: 'Recebida', parent_note_id: null }] }, attachments: [] }, dispose: jest.fn(async () => undefined) };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  jest.mocked(importNotePackage).mockRejectedValueOnce(new Error('Não foi possível conferir o anexo importado.'));
  await render(createElement(NoteImportAction, { db: mockDb as never, ownerId: 'guest', subjectId: 'subject', disabled: false, onImported: jest.fn() }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  expect(await screen.findByText('Não foi possível conferir um anexo da cópia. Tente importar novamente ou peça uma nova cópia.')).toBeTruthy();
  expect(screen.getByText('Recebida')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Importar cópia' }).props.accessibilityState.disabled).toBe(false);
});

it('retries only opening an imported note when navigation fails after a successful import', async () => {
  const archive = { data: { tables: { subject_notes: [{ id: 'old', title: 'Recebida', parent_note_id: null }] }, attachments: [] }, dispose: jest.fn(async () => undefined) };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  jest.mocked(importNotePackage).mockResolvedValueOnce('imported');
  const onImported = jest.fn(async (_id: string) => undefined).mockRejectedValueOnce(new Error('navigation failed'));
  await render(createElement(NoteImportAction, { db: mockDb as never, ownerId: 'guest', subjectId: 'subject', disabled: false, onImported }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  expect(await screen.findByText('A cópia foi importada, mas não foi possível abrir a anotação. Tente abrir novamente ou acesse o caderno.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Importar cópia' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir anotação importada' }));
  expect(importNotePackage).toHaveBeenCalledTimes(1);
  expect(onImported).toHaveBeenCalledTimes(2);
  expect(onImported).toHaveBeenLastCalledWith('imported');
  expect(screen.queryByText('A cópia foi importada, mas não foi possível abrir a anotação. Tente abrir novamente ou acesse o caderno.')).toBeNull();
});

it.each(['close', 'import'])('retries failed temporary cleanup independently after %s', async (action) => {
  const dispose = jest.fn(async () => undefined).mockRejectedValueOnce(new Error('temporary cleanup failed'));
  const archive = { data: { tables: { subject_notes: [{ id: 'old', title: 'Recebida', parent_note_id: null }] }, attachments: [] }, dispose };
  jest.mocked(inspectNotePackage).mockResolvedValueOnce(archive as never);
  jest.mocked(importNotePackage).mockResolvedValueOnce('imported');
  const onImported = jest.fn();
  await render(createElement(NoteImportAction, { db: mockDb as never, ownerId: 'guest', subjectId: 'subject', disabled: false, onImported }));
  await fireEvent.press(screen.getByRole('button', { name: 'Importar anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: action === 'close' ? 'Fechar seleção' : 'Importar cópia' }));
  expect(await screen.findByText('Não foi possível limpar alguns arquivos temporários. Suas anotações foram preservadas.')).toBeTruthy();
  expect(screen.queryByText('Recebida')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar limpar arquivos temporários' }));
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(importNotePackage).toHaveBeenCalledTimes(action === 'close' ? 0 : 1);
  expect(onImported).toHaveBeenCalledTimes(action === 'close' ? 0 : 1);
  expect(screen.queryByText('Não foi possível limpar alguns arquivos temporários. Suas anotações foram preservadas.')).toBeNull();
});

it.each([
  ['page', 'blur'], ['history', 'blur'], ['page', 'account'], ['history', 'account'], ['page', 'note'], ['history', 'note'],
])('ignores pending %s opening after leaving by %s', async (action, exit) => {
  mockParams = { id: 'note-1' };
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([mockNotes[0], { ...mockNotes[1], parentNoteId: 'note-1' }]);
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Conteúdo da anotação');
  let finish!: (note: Awaited<ReturnType<typeof getSubjectNote>>) => void;
  jest.mocked(getSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  if (action === 'page') await fireEvent.press(await screen.findByRole('button', { name: 'Abrir subpágina Geometria' }));
  else {
    await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  }
  if (exit === 'blur') await act(async () => { mockBlurEditor?.(); });
  else {
    if (exit === 'account') mockOwnerId = 'other';
    else mockParams = { id: 'note-2' };
    jest.mocked(getSubjectNote).mockResolvedValueOnce({ ...mockNotes[1] });
    await screen.rerender(createElement(SubjectNoteScreen));
  }
  await act(async () => { finish(mockNotes[1]); });
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.queryByText('Histórico de versões')).toBeNull();
});

it('waits for the current save before deleting a note', async () => {
  mockParams = { id: 'note-1' };
  let resolveSave!: (id: string) => void;
  jest.mocked(saveSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Última alteração');
  await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir anotação' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  expect(deleteSubjectNote).not.toHaveBeenCalled();
  await act(async () => { resolveSave('note-1'); });
  expect(deleteSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', 'note-1');
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(saveSubjectNote).toHaveBeenCalledTimes(1);
});

it('retries the confirmed move to trash and saves the latest draft first', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(deleteSubjectNote).mockRejectedValueOnce(new Error('write failure'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir anotação' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  expect(await screen.findByText('Não foi possível mover para a lixeira. Tente novamente.')).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
  expect(screen.queryByText('Atualizar páginas')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Conteúdo da anotação'), 'Texto após a falha');
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar mover para a lixeira novamente' }));
  expect(deleteSubjectNote).toHaveBeenCalledTimes(2);
  expect(deleteSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1');
  expect(saveSubjectNote).toHaveBeenCalledTimes(1);
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it.each(['blur', 'account', 'note'])('does not leave the current screen after an old trash write finishes (%s)', async (exit) => {
  mockParams = { id: 'note-1' };
  let finish!: () => void;
  jest.mocked(deleteSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir anotação' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  expect(deleteSubjectNote).toHaveBeenCalledTimes(1);
  if (exit === 'blur') await act(async () => { mockBlurEditor?.(); });
  else {
    if (exit === 'account') mockOwnerId = 'other';
    else mockParams = { id: 'note-2' };
    jest.mocked(getSubjectNote).mockResolvedValueOnce(mockNotes[1]);
    await screen.rerender(createElement(SubjectNoteScreen));
  }
  await act(async () => { finish(); });
  expect(mockBack).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

it('does not start the trash write after leaving while autosave is pending', async () => {
  mockParams = { id: 'note-1' };
  let finish!: (id: string) => void;
  jest.mocked(saveSubjectNote).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Rascunho');
  await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Excluir anotação' }));
  await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  await act(async () => { mockBlurEditor?.(); finish('note-1'); });
  expect(deleteSubjectNote).not.toHaveBeenCalled();
  expect(mockBack).not.toHaveBeenCalled();
});

it('keeps displayed labels after a read failure and offers a specific read retry', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(listLabels).mockResolvedValue([{ id: 'label', name: 'Revisão', selected: true }]);
  await render(createElement(SubjectNoteScreen));
  await screen.findByText('Revisão');
  jest.mocked(listLabels).mockRejectedValueOnce(new Error('read failure'));
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectNoteScreen));
  expect(await screen.findByText('Não foi possível atualizar as etiquetas desta anotação.')).toBeTruthy();
  expect(screen.getByLabelText('Etiquetas exibidas no editor').props.children).toBe('Revisão');
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar atualizar etiquetas novamente' }));
  expect(screen.queryByText('Não foi possível atualizar as etiquetas desta anotação.')).toBeNull();
  expect(listLabels).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1');
  expect(saveSubjectNote).not.toHaveBeenCalled();
});

it('ignores an old label read after a newer editor refresh', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Conteúdo da anotação');
  let finish!: (labels: Awaited<ReturnType<typeof listLabels>>) => void;
  jest.mocked(listLabels).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  mockSyncStatus = 'syncing';
  await screen.rerender(createElement(SubjectNoteScreen));
  jest.mocked(listLabels).mockResolvedValueOnce([{ id: 'new', name: 'Prova', selected: true }]);
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectNoteScreen));
  await screen.findByText('Prova');
  await act(async () => { finish([{ id: 'old', name: 'Revisão', selected: true }]); });
  expect(screen.getByLabelText('Etiquetas exibidas no editor').props.children).toBe('Prova');
});

it('opens the trash from all notebooks and restores a page before opening its editor', async () => {
  await render(createElement(NotebooksScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir lixeira de anotações' }));
  expect(mockPush).toHaveBeenLastCalledWith('/note-trash');
  await screen.unmount();
  jest.mocked(listTrashedNotes).mockResolvedValueOnce([{
    ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z',
  }]);
  await render(createElement(NoteTrashScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar anotação Funções' }));
  expect(restoreTrashedNote).toHaveBeenCalledWith(mockDb, 'guest', 'note-1');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/notes/[id]', params: { id: 'note-1' } });
  expect(screen.getByText('Sua lixeira está vazia')).toBeTruthy();
});

it('keeps a trashed page available to retry when restoring it fails', async () => {
  jest.mocked(listTrashedNotes).mockResolvedValueOnce([{
    ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z',
  }]);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  jest.mocked(restoreTrashedNote).mockRejectedValueOnce(new Error('Falha de gravação local.')).mockReturnValueOnce(pending);
  await render(createElement(NoteTrashScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar anotação Funções' }));
  expect(screen.getByRole('alert').props.children).toBe('Não foi possível restaurar. Tente novamente.');
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar restaurar Funções novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar restaurar Funções novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(restoreTrashedNote).toHaveBeenCalledTimes(2);
  await act(async () => { finish(); });
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(restoreTrashedNote).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1');
});

it('distinguishes trash opening and refresh failures and blocks repeated read retries', async () => {
  const trashed = { ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z' };
  let finish!: (notes: typeof trashed[]) => void;
  const pending = new Promise<typeof trashed[]>((resolve) => { finish = resolve; });
  const read = jest.mocked(listTrashedNotes);
  read.mockRejectedValueOnce(new Error('opening failure')).mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('refresh failure'));

  await render(createElement(NoteTrashScreen));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir a lixeira.');
  expect(screen.queryByText('Sua lixeira está vazia')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(read).toHaveBeenCalledTimes(2);
  await act(async () => { finish([trashed]); });

  mockSyncStatus = 'synced';
  await screen.rerender(createElement(NoteTrashScreen));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível atualizar a lixeira. A lista anterior foi mantida.');
  expect(screen.getByText('Funções')).toBeTruthy();
});

it('finishes restoring a note after the trash loses focus without navigating', async () => {
  jest.mocked(listTrashedNotes).mockResolvedValueOnce([{
    ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z',
  }]);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  jest.mocked(restoreTrashedNote).mockReturnValueOnce(pending);
  await render(createElement(NoteTrashScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar anotação Funções' }));
  await act(async () => { mockBlurEditor(); });
  await act(async () => { finish(); });
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockSyncNow).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Sua lixeira está vazia')).toBeTruthy();
});

it('ignores a late discipline read after switching to another notebook', async () => {
  let finish!: (value: SubjectWithSchedule | null) => void;
  jest.mocked(getSubject).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(SubjectScreen));
  mockParams = { id: 'other' };
  jest.mocked(getSubject).mockResolvedValueOnce({ ...mockSubject, id: 'other', name: 'Biologia' });
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([]);
  await screen.rerender(createElement(SubjectScreen));
  expect(await screen.findByText('Biologia')).toBeTruthy();
  await act(async () => { finish(mockSubject); });
  expect(screen.queryByText('Matemática')).toBeNull();
  expect(screen.getByText('Biologia')).toBeTruthy();
  expect(screen.queryByLabelText('Carregando disciplina')).toBeNull();
});

it('distinguishes a notebook opening failure from a missing discipline and blocks repeated retries', async () => {
  let finish!: (subject: SubjectWithSchedule | null) => void;
  const pending = new Promise<SubjectWithSchedule | null>((resolve) => { finish = resolve; });
  const read = jest.mocked(getSubject);
  read.mockRejectedValueOnce(new Error('read failure')).mockReturnValueOnce(pending);

  await render(createElement(SubjectScreen));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir o caderno.');
  expect(screen.queryByText('Disciplina não encontrada')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(read).toHaveBeenCalledTimes(2);

  await act(async () => { finish(null); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Disciplina não encontrada')).toBeTruthy();
});

it('preserves the complete notebook when a background read fails and retries', async () => {
  await render(createElement(SubjectScreen));
  await screen.findByText('Funções');
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([]);
  jest.mocked(listSubjectNoteLabels).mockRejectedValueOnce(new Error('read failure'));
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectScreen));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível atualizar o caderno. O conteúdo anterior foi mantido.');
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.queryByText('Seu caderno começa aqui')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Funções')).toBeTruthy();
});

it('clears notebook progress on blur and ignores a late refresh failure', async () => {
  let fail!: (reason: Error) => void;
  const pending = new Promise<SubjectWithSchedule | null>((_resolve, reject) => { fail = reject; });
  jest.mocked(getSubject).mockResolvedValueOnce(mockSubject).mockReturnValueOnce(pending);
  await render(createElement(SubjectScreen));
  await screen.findByText('Funções');

  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectScreen));
  expect(screen.getByText('Atualizando caderno…')).toHaveProp('accessibilityLiveRegion', 'polite');
  await act(async () => { mockBlurEditor(); });
  expect(screen.queryByText('Atualizando caderno…')).toBeNull();

  await act(async () => { fail(new Error('late failure')); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Funções')).toBeTruthy();
});

it('does not reinsert a restored note from a pending trash read', async () => {
  const trashed = { ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z' };
  jest.mocked(listTrashedNotes).mockResolvedValueOnce([trashed]);
  await render(createElement(NoteTrashScreen));
  await screen.findByText('Funções');
  let finish!: (notes: typeof trashed[]) => void;
  jest.mocked(listTrashedNotes).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(NoteTrashScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Restaurar anotação Funções' }));
  expect(screen.getByText('Sua lixeira está vazia')).toBeTruthy();
  await act(async () => { finish([trashed]); });
  expect(screen.queryByText('Funções')).toBeNull();
  expect(screen.getByText('Sua lixeira está vazia')).toBeTruthy();
});

it('ignores old trash reads after the account changes', async () => {
  let finish!: (notes: Awaited<ReturnType<typeof listTrashedNotes>>) => void;
  jest.mocked(listTrashedNotes).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(NoteTrashScreen));
  mockOwnerId = 'other';
  await screen.rerender(createElement(NoteTrashScreen));
  await screen.findByText('Sua lixeira está vazia');
  await act(async () => { finish([{ ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z' }]); });
  expect(screen.queryByText('Funções')).toBeNull();
});

it('does not navigate from an old account when a pending restore completes', async () => {
  jest.mocked(listTrashedNotes).mockResolvedValueOnce([{ ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null, deletedAt: '2026-12-16T12:00:00.000Z' }]);
  let finish!: () => void;
  jest.mocked(restoreTrashedNote).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(NoteTrashScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar anotação Funções' }));
  mockOwnerId = 'other';
  await screen.rerender(createElement(NoteTrashScreen));
  await act(async () => { finish(); });
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.queryByText('Funções')).toBeNull();
});

it('flushes before history, previews read-only blocks and adopts restored content without resaving the displaced draft', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.changeText(await screen.findByLabelText('Conteúdo da anotação'), 'Rascunho recente');
  jest.useFakeTimers();
  try {
    await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
    await screen.findByText('Histórico de versões');
    expect(saveSubjectNote).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar versão atual' }));
    expect(checkpointSubjectNote).toHaveBeenCalledWith(mockDb, 'guest', 'note-1');
    expect(screen.getByText('Versão guardada no histórico.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Visualizar versão de Funções anteriores/ }));
    await screen.findByText('Restaurar esta versão');
    expect(screen.getAllByLabelText('Conteúdo da anotação').every((input) => input.props.editable === false)).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Restaurar esta versão' }));
    expect(restoreNoteVersion).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar restauração' }));
    expect(restoreNoteVersion).toHaveBeenCalledWith(mockDb, 'guest', 'note-1', 'version-1', mockNotes[0].updatedAt);
    expect(screen.queryByText('Visualizar versão')).toBeNull();
    expect(screen.getByLabelText('Título da anotação').props.value).toBe('Funções anteriores');
    expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe('Conteúdo anterior');
    expect(mockPrevention.enabled).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(saveSubjectNote).toHaveBeenCalledTimes(1);
  } finally { jest.useRealTimers(); }
});

it('keeps the history preview on restore failure and leaves the live draft intact', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(restoreNoteVersion).mockRejectedValueOnce(new Error('A anotação foi alterada.'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Abrir histórico de versões' }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Visualizar versão de Funções anteriores/ }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar esta versão' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Confirmar restauração' }));
  expect(screen.getByRole('alert').props.children).toBe('Não foi possível restaurar esta versão.');
  await fireEvent.press(screen.getByRole('button', { name: 'Voltar à lista de versões' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Fechar histórico' }));
  expect(screen.getByLabelText('Título da anotação').props.value).toBe('Funções');
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe(mockNotes[0].content);
  expect(saveSubjectNote).not.toHaveBeenCalled();
});

it('retries the requested favorite change after a write failure', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(setSubjectNoteFavorite).mockRejectedValueOnce(new Error('write failure'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar aos favoritos' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar alterar favorito novamente' }));
  await waitFor(() => expect(setSubjectNoteFavorite).toHaveBeenCalledTimes(2));
  expect(setSubjectNoteFavorite).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1', true);
  expect(screen.queryByText('Não foi possível atualizar o favorito. Tente novamente.')).toBeNull();
});

it('exposes a navigation error as an assertive accessible alert', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(listNoteLinkTargets).mockRejectedValueOnce(new Error('read failure'));
  await render(createElement(SubjectNoteScreen));
  const warning = await screen.findByText('Não foi possível carregar as páginas. Tente novamente.');
  expect(warning.props.accessibilityRole).toBe('alert');
  expect(warning.props.accessibilityLiveRegion).toBe('assertive');
  expect(screen.getByLabelText('Conteúdo da anotação').props.editable).toBe(true);
});

it('allows retrying a failed version preview without leaving history', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(getNoteVersion).mockRejectedValueOnce(new Error('read failure'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Visualizar versão de Funções anteriores/ }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByLabelText('Carregando versão')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar abrir versão novamente' }));
  expect(await screen.findByText('Restaurar esta versão')).toBeTruthy();
});

it('retries opening history after its note read fails and preserves the current draft', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Conteúdo da anotação');
  jest.mocked(getSubjectNote).mockRejectedValueOnce(new Error('read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  expect(await screen.findByText('Não foi possível abrir o histórico.')).toBeTruthy();
  expect(screen.queryByText('Atualizar páginas')).toBeNull();
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe(mockNotes[0].content);
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar abrir histórico novamente' }));
  expect(await screen.findByText('Histórico de versões')).toBeTruthy();
});

it('retries opening the same page after a read failure without discarding the editor', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([mockNotes[0], { ...mockNotes[1], parentNoteId: 'note-1' }]);
  await render(createElement(SubjectNoteScreen));
  await screen.findByRole('button', { name: 'Abrir subpágina Geometria' });
  jest.mocked(getSubjectNote).mockRejectedValueOnce(new Error('read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir subpágina Geometria' }));
  expect(await screen.findByText('Não foi possível abrir a página. Seu texto continua nesta tela.')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Conteúdo da anotação').props.value).toBe(mockNotes[0].content);
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar abrir página novamente' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/notes/[id]', params: { id: 'note-2' } });
  expect(getSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-2');
});

it('explains an unavailable page and does not navigate to it', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([mockNotes[0], { ...mockNotes[1], parentNoteId: 'note-1' }]);
  await render(createElement(SubjectNoteScreen));
  await screen.findByRole('button', { name: 'Abrir subpágina Geometria' });
  jest.mocked(getSubjectNote).mockResolvedValueOnce(null);
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir subpágina Geometria' }));
  expect(await screen.findByText('Esta página foi excluída ou não está disponível nesta conta. Volte ao caderno para escolher outra anotação.')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it('does not present an empty history when the initial history read fails', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(listNoteVersions).mockRejectedValueOnce(new Error('read failure')).mockResolvedValueOnce([]);
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  expect(await screen.findByText('Não foi possível carregar o histórico. Tente novamente.')).toBeTruthy();
  expect(screen.queryByText('Seu histórico começa aqui')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText('Seu histórico começa aqui')).toBeTruthy();
});

it('retries the failed reference insertion in the requested target instead of only reloading pages', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(appendIncomingNoteReference).mockRejectedValueOnce(new Error('write failure'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Referenciar em Geometria' }));
  expect(await screen.findByText('Não foi possível criar a referência. Tente novamente.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar criar referência novamente' }));
  await waitFor(() => expect(appendIncomingNoteReference).toHaveBeenCalledTimes(2));
  expect(appendIncomingNoteReference).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1', 'note-2');
  expect(screen.queryByText('Não foi possível criar a referência. Tente novamente.')).toBeNull();
});

it('explains when the current content already has a history snapshot', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(checkpointSubjectNote).mockResolvedValueOnce(false);
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Guardar versão atual' }));
  expect(await screen.findByText('O conteúdo atual já está guardado no histórico.')).toBeTruthy();
});

it('retries the actual manual version write after a failure', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(checkpointSubjectNote).mockRejectedValueOnce(new Error('write failure'));
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Guardar versão atual' }));
  expect(await screen.findByText('Não foi possível criar uma versão. Tente novamente.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar guardar versão novamente' }));
  expect(checkpointSubjectNote).toHaveBeenCalledTimes(2);
  expect(checkpointSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', 'note-1');
  expect(screen.getByText('Versão guardada no histórico.')).toBeTruthy();
  expect(screen.queryByText('Não foi possível criar uma versão. Tente novamente.')).toBeNull();
});

it('ignores an old editor navigation read after a newer refresh', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Conteúdo da anotação');
  let finish!: (notes: SubjectNote[]) => void;
  jest.mocked(listSubjectNotes).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  mockSyncStatus = 'syncing';
  await screen.rerender(createElement(SubjectNoteScreen));
  jest.mocked(listSubjectNotes).mockResolvedValueOnce([mockNotes[0], { ...mockNotes[1], title: 'Página atual', parentNoteId: 'note-1' }]);
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectNoteScreen));
  await screen.findByRole('button', { name: 'Abrir subpágina Página atual' });
  await act(async () => { finish([mockNotes[0], { ...mockNotes[1], title: 'Página antiga', parentNoteId: 'note-1' }]); });
  expect(screen.queryByRole('button', { name: 'Abrir subpágina Página antiga' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Abrir subpágina Página atual' })).toBeTruthy();
});

it('ignores a failed old navigation read after a successful current one', async () => {
  mockParams = { id: 'note-1' };
  let fail!: (error: Error) => void;
  jest.mocked(listNoteLinkTargets).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  await render(createElement(SubjectNoteScreen));
  await screen.findByLabelText('Conteúdo da anotação');
  mockSyncStatus = 'synced';
  await screen.rerender(createElement(SubjectNoteScreen));
  await act(async () => { fail(new Error('old read failure')); });
  expect(screen.queryByText('Não foi possível carregar as páginas. Tente novamente.')).toBeNull();
});

it('keeps the latest history list when concurrent retry results arrive out of order', async () => {
  jest.mocked(listNoteVersions).mockRejectedValueOnce(new Error('initial failure'));
  await render(createElement(NoteHistoryModal, { ownerId: 'guest', noteId: 'note-1', onClose: jest.fn(), onRestore: jest.fn() }));
  await screen.findByText('Não foi possível carregar o histórico. Tente novamente.');
  let finish!: (versions: Awaited<ReturnType<typeof listNoteVersions>>) => void;
  jest.mocked(listNoteVersions).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  jest.mocked(listNoteVersions).mockResolvedValueOnce([{ ...mockVersion, title: 'Versão atual' }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  await screen.findByText('Versão atual');
  await act(async () => { finish([{ ...mockVersion, title: 'Versão antiga' }]); });
  expect(screen.queryByText('Versão antiga')).toBeNull();
  expect(screen.getByText('Versão atual')).toBeTruthy();
});

it('does not apply a closed history read to a newly opened history', async () => {
  let finish!: (versions: Awaited<ReturnType<typeof listNoteVersions>>) => void;
  jest.mocked(listNoteVersions).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const props = { ownerId: 'guest', noteId: 'note-1', onClose: jest.fn(), onRestore: jest.fn() };
  await render(createElement(NoteHistoryModal, props));
  await screen.unmount();
  jest.mocked(listNoteVersions).mockResolvedValueOnce([{ ...mockVersion, title: 'Novo histórico' }]);
  await render(createElement(NoteHistoryModal, props));
  await screen.findByText('Novo histórico');
  await act(async () => { finish([{ ...mockVersion, title: 'Histórico fechado' }]); });
  expect(screen.queryByText('Histórico fechado')).toBeNull();
  expect(screen.getByText('Novo histórico')).toBeTruthy();
});

it('retries only the list after the version was saved but its following read failed', async () => {
  mockParams = { id: 'note-1' };
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  await screen.findByRole('button', { name: 'Guardar versão atual' });
  jest.mocked(listNoteVersions).mockRejectedValueOnce(new Error('read failure'));
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar versão atual' }));
  expect(await screen.findByText('Não foi possível carregar o histórico. Tente novamente.')).toBeTruthy();
  expect(screen.getByText('Versão guardada no histórico.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(checkpointSubjectNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Não foi possível carregar o histórico. Tente novamente.')).toBeNull();
});

it('reports an unavailable preview instead of leaving a spinner indefinitely', async () => {
  mockParams = { id: 'note-1' };
  jest.mocked(getNoteVersion).mockResolvedValueOnce(null as never);
  await render(createElement(SubjectNoteScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mais opções da anotação' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Abrir histórico de versões' }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Visualizar versão de Funções anteriores/ }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByLabelText('Carregando versão')).toBeNull();
});

it('lets the user change the global search and favorites from their existing controls', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValue([
    { ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null },
    { ...mockNotes[1], subjectName: 'Matemática', subjectArchivedAt: null },
  ]);
  await render(createElement(NotebooksScreen));
  await screen.findByText('Geometria');
  await fireEvent.press(screen.getByRole('button', { name: 'Favoritas' }));
  await fireEvent.changeText(screen.getByLabelText('Buscar em todas as anotações'), 'inexistente');
  expect(await screen.findByText('Nenhuma anotação encontrada')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Limpar busca e filtros' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Buscar em todas as anotações'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Todas' }));
  expect(await screen.findByText('Geometria')).toBeTruthy();
  expect(screen.getByLabelText('Buscar em todas as anotações').props.value).toBe('');
});

it('shows the empty notebook guidance without a shortcut and explains where to add favorites', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValueOnce([]);
  await render(createElement(NotebooksScreen));
  expect(await screen.findByText('Seus cadernos começam nas disciplinas')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ir para disciplinas' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Favoritas' }));
  expect(screen.getByText('Abra o menu de três pontos de uma anotação e escolha “Adicionar aos favoritos”.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ir para disciplinas' })).toBeNull();
});

it('ignores late results from an earlier label selection', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValue(mockNotes.map((note) => ({ ...note, subjectName: 'Matemática', subjectArchivedAt: null })));
  jest.mocked(listLabels).mockResolvedValue([{ id: 'a', name: 'Prova', selected: false }, { id: 'b', name: 'Revisão', selected: false }]);
  let finish!: (ids: string[]) => void;
  jest.mocked(noteIdsForLabel).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce(['note-2']);
  await render(createElement(NotebooksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Prova' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Revisão' }));
  await waitFor(() => expect(screen.queryByText('Funções')).toBeNull());
  expect(screen.getByText('Geometria')).toBeTruthy();
  await act(async () => { finish(['note-1']); });
  expect(screen.queryByText('Funções')).toBeNull();
  expect(screen.getByText('Geometria')).toBeTruthy();
});

it('keeps the complete prior results after a filter refresh fails and recovers with retry', async () => {
  const notes = mockNotes.map((note) => ({ ...note, subjectName: 'Matemática', subjectArchivedAt: null }));
  jest.mocked(listNotebookNotes).mockResolvedValue(notes);
  jest.mocked(listLabels).mockResolvedValue([{ id: 'a', name: 'Prova', selected: false }]);
  await render(createElement(NotebooksScreen));
  await screen.findByText('Geometria');
  // A partial read must not replace the last complete list.
  jest.mocked(listNotebookNotes).mockResolvedValueOnce([]);
  let finishRetry!: (ids: string[]) => void;
  const pending = new Promise<string[]>((resolve) => { finishRetry = resolve; });
  jest.mocked(noteIdsForLabel).mockRejectedValueOnce(new Error('read failure')).mockReturnValueOnce(pending);
  await fireEvent.press(screen.getByRole('button', { name: 'Prova' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.getByText('Geometria')).toBeTruthy();
  expect(screen.getByText('A consulta falhou. A lista ainda mostra os resultados do filtro anterior.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
  const retry = screen.getByRole('button', { name: 'Tentar novamente', busy: true });
  expect(retry).toBeDisabled();
  await fireEvent.press(retry);
  expect(noteIdsForLabel).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Exibindo os resultados do filtro anterior até atualizar a consulta.')).toBeTruthy();
  await act(async () => { finishRetry(['note-2']); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('Funções')).toBeNull();
  expect(screen.getByText('Geometria')).toBeTruthy();
});

it('clears the previous label failure while a newly selected label is loading', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValue(mockNotes.map((note) => ({ ...note, subjectName: 'Matemática', subjectArchivedAt: null })));
  jest.mocked(listLabels).mockResolvedValue([{ id: 'a', name: 'Prova', selected: false }, { id: 'b', name: 'Revisão', selected: false }]);
  let finish!: (ids: string[]) => void;
  const pending = new Promise<string[]>((resolve) => { finish = resolve; });
  jest.mocked(noteIdsForLabel).mockRejectedValueOnce(new Error('read failure')).mockReturnValueOnce(pending);

  await render(createElement(NotebooksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Prova' }));
  await screen.findByRole('alert');
  await fireEvent.press(screen.getByRole('button', { name: 'Revisão' }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  expect(screen.getByText('Exibindo os resultados do filtro anterior até atualizar a consulta.')).toBeTruthy();

  await act(async () => { finish(['note-1']); });
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(screen.queryByText('Geometria')).toBeNull();
});

it('does not show an empty notebook after an initial read failure', async () => {
  jest.mocked(listNotebookNotes).mockRejectedValueOnce(new Error('read failure'));
  await render(createElement(NotebooksScreen));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('Seus cadernos começam nas disciplinas')).toBeNull();
});
