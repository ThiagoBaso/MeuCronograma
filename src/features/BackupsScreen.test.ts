import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import BackupsScreen from '@/app/backups';
import { backupSummary, createLocalBackup, inspectLocalBackup, restoreLocalBackup, saveLocalBackup, type CreatedBackup, type InspectedBackup } from './backupService';
import type { BackupJob } from './backupArchive';

const mockDb = {};
const mockSyncNow = jest.fn(async () => undefined);
let mockOwnerId = 'guest';
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, usePreventRemove: jest.fn() }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: mockOwnerId, isReady: true, syncNow: mockSyncNow }) }));
jest.mock('@/features/backupService', () => ({ createLocalBackup: jest.fn(), inspectLocalBackup: jest.fn(), restoreLocalBackup: jest.fn(), saveLocalBackup: jest.fn(), backupSummary: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  mockOwnerId = 'guest';
  jest.mocked(backupSummary).mockReturnValue({ disciplines: 0, activities: 0, notes: 1, trash: 0, versions: 0, attachments: 0, records: 1 });
});

function created(name: string) {
  return { name, data: { createdAt: '2026-12-20T12:00:00Z', attachments: [] }, dispose: jest.fn(async () => undefined) } as unknown as CreatedBackup;
}

it.each(['create', 'choose'])('keeps the new backup when old temporary cleanup fails during %s', async (action) => {
  const previous = created('anterior.zip');
  jest.mocked(previous.dispose).mockRejectedValueOnce(new Error('cleanup failed'));
  const next = created('novo.zip');
  jest.mocked(createLocalBackup).mockResolvedValueOnce(previous);
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  if (action === 'create') jest.mocked(createLocalBackup).mockResolvedValueOnce(next);
  else jest.mocked(inspectLocalBackup).mockResolvedValueOnce(next as unknown as InspectedBackup);
  await fireEvent.press(screen.getByRole('button', { name: action === 'create' ? 'Criar backup completo' : 'Escolher backup para restaurar' }));
  expect(await screen.findByText('novo.zip')).toBeTruthy();
  expect(screen.queryByText('anterior.zip')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('O novo backup está disponível. Não foi possível limpar alguns arquivos temporários anteriores; seus dados estão preservados.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar limpar arquivos temporários' }));
  expect(previous.dispose).toHaveBeenCalledTimes(2);
  expect(next.dispose).not.toHaveBeenCalled();
  expect(screen.getByText('novo.zip')).toBeTruthy();
});

it.each(['success', 'failure'])('ignores old backup progress and %s after account change without unlocking the current operation', async (outcome) => {
  let oldJob!: BackupJob;
  let currentJob!: BackupJob;
  let finishOld!: (backup: CreatedBackup) => void;
  let failOld!: (error: Error) => void;
  let finishCurrent!: (backup: CreatedBackup) => void;
  jest.mocked(createLocalBackup).mockImplementationOnce((_db, _owner, job) => {
    oldJob = job!;
    return new Promise((resolve, reject) => { finishOld = resolve; failOld = reject; });
  });
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  mockOwnerId = 'other';
  await screen.rerender(createElement(BackupsScreen));
  expect(() => oldJob.check()).toThrow();
  jest.mocked(createLocalBackup).mockImplementationOnce((_db, _owner, job) => {
    currentJob = job!;
    return new Promise((resolve) => { finishCurrent = resolve; });
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  const old = created('conta-anterior.zip');
  await act(async () => {
    currentJob.progress('Conferindo dados atuais');
    oldJob.progress('Dados da conta anterior');
    if (outcome === 'success') finishOld(old); else failOld(new Error('old failure'));
  });
  expect(screen.queryByText('Dados da conta anterior')).toBeNull();
  expect(screen.queryByText('conta-anterior.zip')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Conferindo dados atuais')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Criar backup completo' }).props.accessibilityState.disabled).toBe(true);
  if (outcome === 'success') expect(old.dispose).toHaveBeenCalledTimes(1);
  await act(async () => { finishCurrent(created('conta-atual.zip')); });
  expect(screen.getByText('conta-atual.zip')).toBeTruthy();
});

it('does not release a backup while its save is still in flight after leaving the account', async () => {
  const backup = created('antigo.zip');
  jest.mocked(createLocalBackup).mockResolvedValueOnce(backup);
  let finish!: (result: 'saved') => void;
  jest.mocked(saveLocalBackup).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar arquivo de backup' }));
  mockOwnerId = 'other';
  await screen.rerender(createElement(BackupsScreen));
  expect(backup.dispose).not.toHaveBeenCalled();
  await act(async () => { finish('saved'); });
  expect(backup.dispose).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Backup salvo e conferido na pasta escolhida.')).toBeNull();
});

it('presents a requested cancellation as a normal result and allows another attempt', async () => {
  let finish!: () => void;
  jest.mocked(createLocalBackup).mockImplementationOnce((_db, _owner, job) => new Promise((_resolve, reject) => {
    finish = () => { try { (job as BackupJob).check(); } catch (error) { reject(error); } };
  }));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  expect(screen.getByText('Preparando…').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.queryByRole('alert')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar operação' }));
  expect(screen.getByText('Cancelamento solicitado. Aguarde…')).toHaveProp('accessibilityLiveRegion', 'polite');
  const cancel = screen.getByRole('button', { name: 'Cancelar operação' });
  expect(cancel).toBeDisabled();
  await fireEvent.press(cancel);
  await act(async () => { finish(); });
  const notice = screen.getByText('Operação cancelada. Seus dados foram preservados. Você pode tentar novamente.');
  expect(notice.props.accessibilityLiveRegion).toBe('polite');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByText('Não foi possível concluir. Tente novamente.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Criar backup completo' }).props.accessibilityState.disabled).toBe(false);
});

it('reports a canceled file selection and keeps the previous preview available', async () => {
  const preview = created('prévia-anterior.zip') as unknown as InspectedBackup;
  jest.mocked(inspectLocalBackup).mockResolvedValueOnce(preview).mockResolvedValueOnce(null);
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher backup para restaurar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher backup para restaurar' }));

  expect(screen.getByText('Seleção de arquivo cancelada. Você pode escolher um backup novamente.')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(screen.getByText('prévia-anterior.zip')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Adicionar dados deste backup' })).toBeEnabled();
  expect(preview.dispose).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('announces temporary cleanup in progress, a remaining failure and eventual success', async () => {
  const previous = created('anterior.zip');
  const dispose = jest.mocked(previous.dispose);
  let fail!: (error: Error) => void;
  const pending = new Promise<void>((_resolve, reject) => { fail = reject; });
  dispose.mockRejectedValueOnce(new Error('cleanup failed')).mockReturnValueOnce(pending);
  jest.mocked(createLocalBackup).mockResolvedValueOnce(previous).mockResolvedValueOnce(created('novo.zip'));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));

  const name = 'Tentar limpar arquivos temporários';
  await fireEvent.press(screen.getByRole('button', { name }));
  expect(screen.getByText('Limpando arquivos temporários…')).toHaveProp('accessibilityLiveRegion', 'polite');
  const cleanup = screen.getByRole('button', { name, busy: true });
  expect(cleanup).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Cancelar operação' })).toBeNull();
  await fireEvent.press(cleanup);
  expect(dispose).toHaveBeenCalledTimes(2);

  await act(async () => { fail(new Error('cleanup failed again')); });
  expect(screen.getByText('Ainda há arquivos temporários para remover. Seus dados estão preservados. Você pode tentar limpar novamente.')).toBeTruthy();
  expect(screen.getByText('novo.zip')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name }));
  expect(screen.getByText('Arquivos temporários removidos.')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(screen.queryByRole('button', { name })).toBeNull();
  expect(dispose).toHaveBeenCalledTimes(3);
});

it('still presents an unexpected backup failure as an error', async () => {
  jest.mocked(createLocalBackup).mockRejectedValueOnce(new Error('I/O failure'));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  const error = await screen.findByText('Não foi possível concluir. Tente novamente.');
  expect(error.props.accessibilityRole).toBe('alert');
  expect(error.props.accessibilityLiveRegion).toBe('assertive');
});

it.each([false, true])('preserves the completed restore when temporary cleanup fails (already imported: %s)', async (alreadyImported) => {
  const dispose = jest.fn(async () => undefined).mockRejectedValueOnce(new Error('cleanup failed'));
  const preview = { name: 'backup.zip', data: { createdAt: '2026-12-20T12:00:00Z' }, dispose } as unknown as InspectedBackup;
  jest.mocked(inspectLocalBackup).mockResolvedValueOnce(preview);
  jest.mocked(restoreLocalBackup).mockResolvedValueOnce({ alreadyImported });
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Escolher backup para restaurar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Adicionar dados deste backup' }));
  expect(await screen.findByText('A restauração foi concluída. Alguns arquivos temporários ainda precisam ser removidos; seus dados estão preservados.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Adicionar dados deste backup' })).toBeNull();
  expect(mockSyncNow).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar limpar arquivos temporários' }));
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(restoreLocalBackup).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('A restauração foi concluída. Alguns arquivos temporários ainda precisam ser removidos; seus dados estão preservados.')).toBeNull();
});
