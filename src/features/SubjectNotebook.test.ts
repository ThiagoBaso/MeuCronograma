import { createElement } from 'react';
import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SubjectsScreen from '@/app/(tabs)/subjects';
import HomeScreen from '@/app/(tabs)/index';
import SubjectScreen from '@/app/subjects/[id]';
import SubjectNoteScreen from '@/app/notes/[id]';
import NotebooksScreen from '@/app/notebooks';
import NoteTrashScreen from '@/app/note-trash';
import { listSubjects, saveSubjectWithSchedule } from '@/data/repositories';
import { listSubjectNoteLabels } from '@/data/noteLabels';
import { appendIncomingNoteReference, deleteSubjectNote, getSubjectNote, listSubjectNotes, saveSubjectNote, listNotebookNotes, listTrashedNotes, restoreTrashedNote, setSubjectNoteFavorite, listNoteLinkTargets } from '@/data/subjectNotes';
import { checkpointSubjectNote, getNoteVersion, listNoteVersions, restoreNoteVersion, type NoteVersionDocument } from '@/data/noteVersions';
import { exportNotePdf, importNotePackage, inspectNotePackage } from '@/features/noteShareService';
import type { SubjectNote, SubjectWithSchedule } from '@/types/domain';
import { noteDocumentText, textNoteDocument } from '@/types/noteDocument';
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
  default: ({ initialDocument, editable, onDocumentChange, title, onTitleChange, onCreateBacklink }: NoteBodyEditorProps) => {
    const React = require('react');
    const { Pressable, Text, TextInput } = require('react-native');
    const { noteDocumentText, textNoteDocument } = require('@/types/noteDocument');
    const [text, setText] = React.useState(noteDocumentText(initialDocument));
    return React.createElement(React.Fragment, null, onTitleChange && React.createElement(TextInput, { accessibilityLabel: 'Título da anotação', value: title, onChangeText: onTitleChange }), onCreateBacklink && React.createElement(Pressable, { accessibilityRole: 'button', accessibilityLabel: 'Referenciar em Geometria', onPress: () => onCreateBacklink('note-2') }, React.createElement(Text, null, 'Referenciar em Geometria')), React.createElement(TextInput, {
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
  Stack: { Screen: ({ options }: { options: { header?: () => unknown; headerRight?: () => unknown } }) => options.header?.() ?? options.headerRight?.() ?? null },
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
jest.mock('@/features/noteShareService', () => ({ createNotePackage: jest.fn(), exportNotePdf: jest.fn(), inspectNotePackage: jest.fn(), importNotePackage: jest.fn() }));
jest.mock('@/features/useTaskRefresh', () => ({
  useTaskRefresh: (reload: (isCurrent: () => boolean) => Promise<void>) => {
    require('react').useEffect(() => { void reload(() => true); }, [reload]);
    return { loaded: true, error: false, retry: () => reload(() => true).catch(() => undefined), reset: () => undefined };
  },
}));
jest.mock('@/data/recurringTasks', () => ({ refreshRecurringTasks: jest.fn(async () => undefined) }));
jest.mock('@/data/repositories', () => ({
  getSubject: jest.fn(async () => ({ ...mockSubject })), listSubjects: jest.fn(async () => [{ ...mockSubject }]),
  saveSubjectWithSchedule: jest.fn(async () => 'subject'), saveScheduleSlot: jest.fn(), deleteScheduleSlot: jest.fn(), setSubjectArchived: jest.fn(),
  listTasks: jest.fn(async () => []),
  listDaySchedule: jest.fn(async () => [{ id: 'slot', subjectId: 'subject', subjectName: 'Matemática',
    subjectColorId: 'blue', startTime: '08:00', endTime: '09:00', teacher: 'Ana', room: null }]),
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
  jest.mocked(listSubjects).mockReset().mockResolvedValue([{ ...mockSubject }]);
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

it('offers creation in the empty active disciplines list without changing the archived empty state', async () => {
  jest.mocked(listSubjects).mockResolvedValue([]);
  await render(createElement(SubjectsScreen));
  await screen.findByText('Sua rotina começa aqui');
  await fireEvent.press(screen.getByRole('button', { name: 'Criar primeira disciplina' }));
  expect(screen.getByText('Adicionar disciplina')).toBeTruthy();
  await fireEvent.press(screen.getByText('Cancelar'));
  await fireEvent.press(screen.getByText('Ver arquivadas'));
  expect(await screen.findByText('Nenhuma disciplina arquivada')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Criar primeira disciplina' })).toBeNull();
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
  await fireEvent.press(screen.getByRole('button', { name: 'Limpar busca e filtros' }));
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
  expect(saveSubjectNote).toHaveBeenLastCalledWith(mockDb, 'guest', {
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
  await fireEvent.press(screen.getByRole('button', { name: 'Importar cópia' }));
  await waitFor(() => expect(importNotePackage).toHaveBeenCalledWith(mockDb, 'guest', 'subject', archive, expect.any(Function)));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/notes/[id]', params: { id: 'nova-nota' } });
  expect(archive.dispose).toHaveBeenCalled();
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
  jest.mocked(restoreTrashedNote).mockRejectedValueOnce(new Error('Falha de gravação local.'));
  await render(createElement(NoteTrashScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Restaurar anotação Funções' }));
  expect(screen.getByRole('alert').props.children).toBe('Não foi possível restaurar. Tente novamente.');
  expect(screen.getByText('Funções')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Restaurar anotação Funções' }));
  expect(mockPush).toHaveBeenCalledTimes(1);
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

it('clears the global search and favorites together when no notes match', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValue([
    { ...mockNotes[0], subjectName: 'Matemática', subjectArchivedAt: null },
    { ...mockNotes[1], subjectName: 'Matemática', subjectArchivedAt: null },
  ]);
  await render(createElement(NotebooksScreen));
  await screen.findByText('Geometria');
  await fireEvent.press(screen.getByRole('button', { name: 'Favoritas' }));
  await fireEvent.changeText(screen.getByLabelText('Buscar em todas as anotações'), 'inexistente');
  await fireEvent.press(screen.getByRole('button', { name: 'Limpar busca e filtros' }));
  expect(await screen.findByText('Geometria')).toBeTruthy();
  expect(screen.getByLabelText('Buscar em todas as anotações').props.value).toBe('');
});

it('offers disciplines for an empty notebook and explains favorites using the current menu', async () => {
  jest.mocked(listNotebookNotes).mockResolvedValueOnce([]);
  await render(createElement(NotebooksScreen));
  await fireEvent.press(await screen.findByRole('button', { name: 'Ir para disciplinas' }));
  expect(mockPush).toHaveBeenCalledWith('/(tabs)/subjects');
  await fireEvent.press(screen.getByRole('button', { name: 'Favoritas' }));
  expect(screen.getByText('Abra o menu de três pontos de uma anotação e escolha “Adicionar aos favoritos”.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ir para disciplinas' })).toBeNull();
});
