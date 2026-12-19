import { shareAsync } from 'expo-sharing';
import { shareNoteFile } from './shareNoteFile';

let mockCopy: jest.Mock;
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class { create() {} },
  File: class {
    uri = 'file:///compartilhamento.zip'; exists = false;
    copy() { return mockCopy(); }
    delete() {}
  },
}));

it('waits until the package is copied before opening the share sheet', async () => {
  let finish!: () => void;
  mockCopy = jest.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const action = shareNoteFile('origem', 'anotacao.zip');
  await Promise.resolve(); await Promise.resolve();
  expect(mockCopy).toHaveBeenCalled();
  expect(shareAsync).not.toHaveBeenCalled();
  finish(); await action;
  expect(shareAsync).toHaveBeenCalledTimes(1);
});

it('does not open the share sheet if the active account changes while copying', async () => {
  jest.mocked(shareAsync).mockClear();
  let finish!: () => void;
  mockCopy = jest.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  let active = true;
  const action = shareNoteFile('origem', 'anotacao.zip', () => active);
  await Promise.resolve(); await Promise.resolve();
  active = false; finish();
  await expect(action).rejects.toThrow('conta mudou');
  expect(shareAsync).not.toHaveBeenCalled();
});
