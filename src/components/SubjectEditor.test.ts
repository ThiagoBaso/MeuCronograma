import { createElement } from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SubjectEditor } from './SubjectEditor';
import { saveSubjectWithSchedule, setSubjectArchived } from '@/data/repositories';
import type { SubjectWithSchedule } from '@/types/domain';

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));
jest.mock('react-native-reanimated', () => ({ getUseOfValueInStyleWarning: () => '' }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
let mockOwnerId = 'guest';
const mockSyncNow = jest.fn(async () => undefined);
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: mockOwnerId, isReady: true, syncNow: mockSyncNow }) }));
jest.mock('@/data/repositories', () => ({ saveSubjectWithSchedule: jest.fn(), setSubjectArchived: jest.fn() }));
const subject: SubjectWithSchedule = { id: 'subject', name: 'Matemática', teacher: 'Ana', kind: 'academic', colorId: 'blue', archivedAt: null,
  updatedAt: '2026-12-20T12:00:00Z', schedule: [{ id: 'slot', subjectId: 'subject', weekday: 1, startTime: '08:00', endTime: '09:00', room: 'Sala 1', updatedAt: '2026-12-20T12:00:00Z' }] };
beforeEach(() => { mockOwnerId = 'guest'; jest.clearAllMocks(); jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => jest.restoreAllMocks());

it('formats discipline start and end times while typing and saves HH:MM values', async () => {
  jest.mocked(saveSubjectWithSchedule).mockResolvedValueOnce('subject');
  await render(createElement(SubjectEditor, { subject, onClose: jest.fn(), onSaved: jest.fn() }));
  await fireEvent.changeText(screen.getByLabelText('Início'), '193');
  expect(screen.getByLabelText('Início').props.value).toBe('19:3');
  await fireEvent.changeText(screen.getByLabelText('Início'), '19');
  expect(screen.getByLabelText('Início').props.value).toBe('19');
  await fireEvent.changeText(screen.getByLabelText('Início'), '1930');
  await fireEvent.changeText(screen.getByLabelText('Fim'), '2015');
  expect(screen.getByLabelText('Início').props.value).toBe('19:30');
  expect(screen.getByLabelText('Fim').props.value).toBe('20:15');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(saveSubjectWithSchedule).toHaveBeenLastCalledWith(expect.anything(), 'guest', expect.objectContaining({ id: 'subject' }),
    [expect.objectContaining({ startTime: '19:30', endTime: '20:15' })], []);
});

it('validates and saves slots when creating an everyday discipline', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.mocked(saveSubjectWithSchedule).mockResolvedValueOnce('everyday');
  await render(createElement(SubjectEditor, { onClose: jest.fn(), onSaved: jest.fn() }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Cotidiano' }));
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Alimentação, Exercícios, Trabalho'), 'Treino');
  expect(screen.queryByPlaceholderText('Nome do professor')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar horário' }));
  expect(screen.getByPlaceholderText('19:00').props.value).toBe('');
  expect(screen.getByPlaceholderText('20:00').props.value).toBe('');
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Seg' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Qua' }));
  await fireEvent.changeText(screen.getByLabelText('Início'), '2030');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[0]).toBe('Horário inválido');
  expect(saveSubjectWithSchedule).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Fim'), '2145');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(saveSubjectWithSchedule).toHaveBeenCalledWith(expect.anything(), 'guest', expect.objectContaining({ kind: 'everyday', name: 'Treino' }),
    [{ weekday: 1, startTime: '20:30', endTime: '21:45', room: '' },
      { weekday: 3, startTime: '20:30', endTime: '21:45', room: '' }], []);
});

it('keeps the slots when switching discipline kind and removes only those explicitly deleted', async () => {
  const second = { ...subject.schedule[0], id: 'second', weekday: 3 };
  jest.mocked(saveSubjectWithSchedule).mockResolvedValueOnce(subject.id);
  await render(createElement(SubjectEditor, { subject: { ...subject, schedule: [subject.schedule[0], second] }, onClose: jest.fn(), onSaved: jest.fn() }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Cotidiano' }));
  expect(screen.getAllByLabelText('Início')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Qua' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(saveSubjectWithSchedule).toHaveBeenCalledWith(expect.anything(), 'guest', expect.objectContaining({ kind: 'everyday', teacher: 'Ana' }),
    [expect.objectContaining({ id: 'slot' })], ['second']);
});

it.each([false, true])('locks discipline fields during a pending save and preserves input on failure (%s)', async (failure) => {
  // Reanimated's development transform warns about the static palette's `.value` property.
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.mocked(saveSubjectWithSchedule).mockReset();
  let finish!: (id: string) => void;
  let fail!: (error: Error) => void;
  jest.mocked(saveSubjectWithSchedule).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  const onClose = jest.fn();
  await render(createElement(SubjectEditor, { subject, onClose, onSaved: jest.fn() }));
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Engenharia de Software'), 'Cálculo');
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(screen.getByPlaceholderText('Ex.: Engenharia de Software').props.editable).toBe(false);
  expect(screen.getByPlaceholderText('Nome do professor').props.editable).toBe(false);
  expect(screen.getByLabelText('Início').props.editable).toBe(false);
  expect(screen.getByLabelText('Fim').props.editable).toBe(false);
  expect(screen.getByLabelText('Sala').props.editable).toBe(false);
  expect(screen.getAllByRole('radio').every((radio) => radio.props.accessibilityState.disabled)).toBe(true);
  await fireEvent.changeText(screen.getByPlaceholderText('Ex.: Engenharia de Software'), 'Alteração concorrente');
  await fireEvent.press(screen.getByText('Cotidiano'));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  expect(saveSubjectWithSchedule).toHaveBeenCalledTimes(1);
  await act(async () => { if (failure) fail(new Error('write failed')); else finish('subject'); });
  expect(onClose).toHaveBeenCalledTimes(failure ? 0 : 1);
  expect(screen.getByPlaceholderText('Ex.: Engenharia de Software').props.value).toBe('Cálculo');
  expect(screen.getByPlaceholderText('Ex.: Engenharia de Software').props.editable).toBe(true);
});

it.each([['save', false], ['save', true], ['archive', false], ['archive', true]] as const)('ignores a pending %s completion after changing accounts (failure: %s)', async (operation, failure) => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let finish!: () => void;
  let fail!: (error: Error) => void;
  if (operation === 'save') jest.mocked(saveSubjectWithSchedule).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = () => resolve('subject'); fail = reject; }));
  else jest.mocked(setSubjectArchived).mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
  const onClose = jest.fn(); const onSaved = jest.fn();
  await render(createElement(SubjectEditor, { subject, onClose, onSaved }));
  if (operation === 'save') await fireEvent.press(screen.getByRole('button', { name: 'Salvar disciplina' }));
  else {
    await fireEvent.press(screen.getByLabelText('Arquivar disciplina'));
    await act(async () => { jest.mocked(Alert.alert).mock.calls.at(-1)![2]![1].onPress?.(); });
  }
  jest.mocked(Alert.alert).mockClear();
  mockOwnerId = 'other';
  await screen.rerender(createElement(SubjectEditor, { onClose, onSaved }));
  await act(async () => { if (failure) fail(new Error('old write failed')); else finish(); });
  expect(onClose).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
  expect(mockSyncNow).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
});
