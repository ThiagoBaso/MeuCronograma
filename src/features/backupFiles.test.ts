import { backupIO } from './backupFiles';

const mockFiles = new Set<string>();
let mockDeleteFailure = false;
jest.mock('expo-crypto', () => ({ randomUUID: () => 'temporary' }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('./noteAttachmentFiles', () => ({ removeImportedAttachment: jest.fn() }));
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...parts: string[]) { this.uri = parts.join('/'); }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: Array<string | Directory>) { this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/'); }
    get exists() { return mockFiles.has(this.uri); }
    create() { mockFiles.add(this.uri); }
    open() { return { close() {}, writeBytes() {} }; }
    delete() { if (mockDeleteFailure) throw new Error('Temporary delete failed'); mockFiles.delete(this.uri); }
  }
  return { Directory, File, FileMode: { WriteOnly: 'write' }, Paths: { cache: 'cache', document: 'files' } };
});

it('retries an actual temporary file deletion after failure and preserves untracked files', async () => {
  const writer = await backupIO.create('test.zip');
  await writer.close();
  mockDeleteFailure = true;
  await expect(backupIO.dispose(writer.key)).rejects.toThrow('Temporary delete failed');
  expect(mockFiles.has(writer.key)).toBe(true);
  mockDeleteFailure = false;
  await backupIO.dispose(writer.key);
  expect(mockFiles.has(writer.key)).toBe(false);
  mockFiles.add('files/original.zip');
  await backupIO.dispose('files/original.zip');
  expect(mockFiles.has('files/original.zip')).toBe(true);
});
