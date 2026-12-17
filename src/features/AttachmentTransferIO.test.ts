import { attachmentTransferIO } from './attachmentTransferIO';

const mockFiles = new Map<string, Uint8Array<ArrayBuffer>>();
let mockWriteFailure = false;
jest.mock('expo-crypto', () => ({ randomUUID: () => 'download' }));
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
    get size() { return mockFiles.get(this.uri)?.length; }
    async bytes() { return mockFiles.get(this.uri); }
    write(bytes: Uint8Array<ArrayBuffer>) { mockFiles.set(this.uri, bytes); if (mockWriteFailure) throw new Error('Disk full'); }
    delete() { mockFiles.delete(this.uri); }
    move(destination: File) {
      mockFiles.set(destination.uri, mockFiles.get(this.uri)!);
      mockFiles.delete(this.uri);
      this.uri = destination.uri; // Expo File.move mutates the instance URI.
    }
  }
  return { Directory, File, Paths: { document: 'files' } };
});

beforeEach(() => { mockFiles.clear(); mockWriteFailure = false; });
it('keeps a successfully moved download instead of deleting its new destination during cleanup', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  await attachmentTransferIO.write('a.pdf', bytes, 'application/pdf');
  expect(await attachmentTransferIO.read('a.pdf')).toEqual(bytes);
  expect([...mockFiles.keys()]).toEqual(['files/note-attachments/a.pdf']);
});
it('removes a failed partial download and preserves an existing file', async () => {
  const previous = new Uint8Array([5, 6]);
  mockFiles.set('files/note-attachments/a.pdf', previous);
  mockWriteFailure = true;
  await expect(attachmentTransferIO.write('a.pdf', new Uint8Array([1]), 'application/pdf')).rejects.toThrow('Disk full');
  expect(await attachmentTransferIO.read('a.pdf')).toEqual(previous);
  expect([...mockFiles.keys()]).toEqual(['files/note-attachments/a.pdf']);
});
