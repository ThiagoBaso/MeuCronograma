import { act, renderHook } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useNoteAttachments } from './useNoteAttachments';
import { pickAttachment, persistAttachment, removeImportedAttachment, imageAttachmentSource, openAttachmentFile } from './noteAttachmentFiles';
import { MAX_IMAGE_BYTES } from '@/types/noteAttachments';
import { userMessage } from './userMessage';
import { registerNoteAttachment, getNoteAttachment } from '@/data/noteAttachments';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-asset' }));
jest.mock('./noteAttachmentFiles', () => ({
  pickAttachment: jest.fn(async () => null), persistAttachment: jest.fn(async () => undefined),
  removeImportedAttachment: jest.fn(async () => undefined), imageAttachmentSource: jest.fn(async () => 'data:image/png;base64,AA=='),
  openAttachmentFile: jest.fn(async () => undefined),
}));
jest.mock('@/data/noteAttachments', () => ({ registerNoteAttachment: jest.fn(async () => undefined), getNoteAttachment: jest.fn() }));
const db = {} as SQLiteDatabase;
const image = { name: 'Célula.png', mimeType: 'image/png', size: 42, sourceUri: 'file:///selected/Célula.png' };

beforeEach(() => { jest.clearAllMocks(); jest.mocked(pickAttachment).mockReset().mockResolvedValue(null);
  jest.mocked(getNoteAttachment).mockReset();
  jest.mocked(imageAttachmentSource).mockReset().mockResolvedValue('data:image/png;base64,AA==');
  jest.mocked(openAttachmentFile).mockReset().mockResolvedValue(undefined);
  jest.mocked(registerNoteAttachment).mockReset().mockResolvedValue(undefined); });

const stored = { id: 'image', noteId: 'note', name: 'Foto.png', mimeType: 'image/png', size: 42, storageKey: 'image.png' };

it('keeps oversized preview guidance without syncing and still opens the file', async () => {
  jest.mocked(getNoteAttachment).mockResolvedValue({ ...stored, size: MAX_IMAGE_BYTES + 1 });
  const recover = jest.fn();
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', undefined, recover));
  const failure = await result.current.onResolveAttachment('image', true).catch(error => error);
  expect(userMessage(failure, 'fallback')).toBe('Esta imagem é muito grande para a prévia. Abra o arquivo para visualizá-la.');
  expect(imageAttachmentSource).not.toHaveBeenCalled();
  await result.current.onOpenAttachment('image');
  expect(openAttachmentFile).toHaveBeenCalledWith('image.png', 'image/png', 'Foto.png');
  expect(recover).not.toHaveBeenCalled();
});

it.each(['preview', 'viewer', 'database'])('does not sync unrelated %s failures', async (kind) => {
  const failure = new Error(kind === 'viewer' ? 'Não há um aplicativo disponível para abrir este tipo de arquivo.' : 'internal read failure');
  jest.mocked(getNoteAttachment).mockResolvedValue(stored);
  if (kind === 'preview') jest.mocked(imageAttachmentSource).mockRejectedValueOnce(failure);
  if (kind === 'viewer') jest.mocked(openAttachmentFile).mockRejectedValueOnce(failure);
  if (kind === 'database') jest.mocked(getNoteAttachment).mockRejectedValueOnce(failure);
  const recover = jest.fn();
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', undefined, recover));
  await expect(kind === 'viewer' ? result.current.onOpenAttachment('image') : result.current.onResolveAttachment('image', true)).rejects.toBe(failure);
  expect(recover).not.toHaveBeenCalled();
  if (kind === 'viewer') expect(userMessage(failure, 'fallback')).toBe(failure.message);
});

it.each(['metadata', 'preview', 'open'])('recovers missing local %s once and retries with the same owner', async (kind) => {
  jest.mocked(getNoteAttachment).mockResolvedValue(stored);
  if (kind === 'metadata') jest.mocked(getNoteAttachment).mockRejectedValueOnce(new Error('Este arquivo não está disponível neste aparelho.'));
  if (kind === 'preview') jest.mocked(imageAttachmentSource).mockRejectedValueOnce(new Error('A cópia local deste arquivo não foi encontrada.'));
  if (kind === 'open') jest.mocked(openAttachmentFile).mockRejectedValueOnce(new Error('A cópia local deste arquivo não foi encontrada.'));
  const recover = jest.fn(async () => undefined);
  const { result } = await renderHook(() => useNoteAttachments(db, 'owner', undefined, recover));
  if (kind === 'open') await result.current.onOpenAttachment('image');
  else expect((await result.current.onResolveAttachment('image', true)).src).toContain('data:image/png');
  expect(recover).toHaveBeenCalledTimes(1);
  expect(getNoteAttachment).toHaveBeenCalledTimes(2);
  expect(getNoteAttachment).toHaveBeenNthCalledWith(2, db, 'owner', 'image');
});

it('preserves the missing-file guidance when recovery itself fails and never loops', async () => {
  const missing = new Error('Este arquivo não está disponível neste aparelho.');
  jest.mocked(getNoteAttachment).mockRejectedValue(missing);
  const recover = jest.fn().mockRejectedValueOnce(new Error('private server details')).mockResolvedValue(undefined);
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', undefined, recover));
  await expect(result.current.onOpenAttachment('image')).rejects.toBe(missing);
  expect(getNoteAttachment).toHaveBeenCalledTimes(1);
  await expect(result.current.onOpenAttachment('image')).rejects.toBe(missing);
  expect(recover).toHaveBeenCalledTimes(2);
  expect(getNoteAttachment).toHaveBeenCalledTimes(3);
});

it('does not create a blank page or copy bytes when the picker is canceled', async () => {
  const ensureNote = jest.fn(async () => 'note');
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', ensureNote));
  await act(async () => { expect(await result.current.onPickAttachment('image')).toBeNull(); });
  expect(ensureNote).not.toHaveBeenCalled();
  expect(persistAttachment).not.toHaveBeenCalled();
  expect(registerNoteAttachment).not.toHaveBeenCalled();
  expect(result.current.importing).toBe(false);
});

it('copies bytes before registering an immutable ID and returns only portable block metadata', async () => {
  jest.mocked(pickAttachment).mockResolvedValueOnce(image);
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', async () => 'note'));
  await act(async () => {
    expect(await result.current.onPickAttachment('image')).toEqual({ id: 'new-asset', name: 'Célula.png', mimeType: 'image/png', size: 42 });
  });
  expect(persistAttachment).toHaveBeenCalledWith('new-asset.png', image);
  expect(registerNoteAttachment).toHaveBeenCalledWith(db, 'guest', expect.objectContaining({ id: 'new-asset', noteId: 'note', storageKey: 'new-asset.png' }));
  expect(jest.mocked(persistAttachment).mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(registerNoteAttachment).mock.invocationCallOrder[0]);
});

it('rolls back a new binary on metadata failure and leaves the caller able to retry', async () => {
  jest.mocked(pickAttachment).mockResolvedValueOnce(image);
  jest.mocked(registerNoteAttachment).mockRejectedValueOnce(new Error('disco cheio'));
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', async () => 'note'));
  await act(async () => { await expect(result.current.onPickAttachment('image')).rejects.toThrow('disco cheio'); });
  expect(removeImportedAttachment).toHaveBeenCalledWith('new-asset.png');
  expect(result.current.importing).toBe(false);
});

it('does not remove an existing file when storage rejects a new import before creating a copy', async () => {
  jest.mocked(pickAttachment).mockResolvedValueOnce(image);
  jest.mocked(persistAttachment).mockRejectedValueOnce(new Error('Identificador já existe'));
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest', async () => 'note'));
  await act(async () => { await expect(result.current.onPickAttachment('image')).rejects.toThrow('já existe'); });
  expect(registerNoteAttachment).not.toHaveBeenCalled();
  expect(removeImportedAttachment).not.toHaveBeenCalled();
});

it('does not read image bytes for a file card and rejects unavailable assets without exposing another owner', async () => {
  jest.mocked(getNoteAttachment).mockResolvedValue({ id: 'image', noteId: 'note', name: 'Foto.png', mimeType: 'image/png', size: 42, storageKey: 'image.png' });
  const { result } = await renderHook(() => useNoteAttachments(db, 'guest'));
  expect(await result.current.onResolveAttachment('image')).toEqual({ id: 'image', name: 'Foto.png', mimeType: 'image/png', size: 42 });
  expect(imageAttachmentSource).not.toHaveBeenCalled();
  expect((await result.current.onResolveAttachment('image', true)).src).toBe('data:image/png;base64,AA==');
  expect(getNoteAttachment).toHaveBeenLastCalledWith(db, 'guest', 'image');
  jest.mocked(getNoteAttachment).mockRejectedValueOnce(new Error('Arquivo indisponível'));
  await expect(result.current.onResolveAttachment('other')).rejects.toThrow('indisponível');
});
