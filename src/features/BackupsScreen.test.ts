import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import BackupsScreen from '@/app/backups';
import { createLocalBackup } from './backupService';
import type { BackupJob } from './backupArchive';

const mockDb = {};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, usePreventRemove: jest.fn() }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ ownerId: 'guest', isReady: true, syncNow: jest.fn() }) }));
jest.mock('@/features/backupService', () => ({ createLocalBackup: jest.fn(), inspectLocalBackup: jest.fn(), restoreLocalBackup: jest.fn(), saveLocalBackup: jest.fn(), backupSummary: jest.fn() }));

it('presents a requested cancellation as a normal result and allows another attempt', async () => {
  let finish!: () => void;
  jest.mocked(createLocalBackup).mockImplementationOnce((_db, _owner, job) => new Promise((_resolve, reject) => {
    finish = () => { try { (job as BackupJob).check(); } catch (error) { reject(error); } };
  }));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar operação' }));
  await act(async () => { finish(); });
  expect(screen.getByText('Operação cancelada. Seus dados foram preservados. Você pode tentar novamente.')).toBeTruthy();
  expect(screen.queryByText('Não foi possível concluir. Tente novamente.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Criar backup completo' }).props.accessibilityState.disabled).toBe(false);
});

it('still presents an unexpected backup failure as an error', async () => {
  jest.mocked(createLocalBackup).mockRejectedValueOnce(new Error('I/O failure'));
  await render(createElement(BackupsScreen));
  await fireEvent.press(screen.getByRole('button', { name: 'Criar backup completo' }));
  expect(await screen.findByText('Não foi possível concluir. Tente novamente.')).toBeTruthy();
});
