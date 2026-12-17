/// <reference types="node" />
import { createHash } from 'node:crypto';
import type { BackupIO } from '../backupFiles.types';

export function memoryBackupIO() {
  const files = new Map<string, Uint8Array>();
  const temporary = new Set<string>();
  let serial = 0;
  let selected: string | null = null;
  const io: BackupIO = {
    async create() {
      const key = `temp:${++serial}`;
      const chunks: Uint8Array[] = [];
      temporary.add(key);
      return { key, async write(bytes) { chunks.push(new Uint8Array(bytes)); },
        async close() { const data = new Uint8Array(chunks.reduce((size, part) => size + part.length, 0));
          let offset = 0; for (const part of chunks) { data.set(part, offset); offset += part.length; } files.set(key, data); chunks.length = 0; },
        async abort() { chunks.length = 0; files.delete(key); temporary.delete(key); } };
    },
    async *read(key) { const bytes = files.get(key); if (!bytes) throw new Error('Arquivo ausente');
      for (let i = 0; i < bytes.length; i += 73) yield bytes.slice(i, i + 73); },
    async size(key) { const bytes = files.get(key); if (!bytes) throw new Error('Arquivo ausente'); return bytes.length; },
    async hash(key) { const bytes = files.get(key); if (!bytes) throw new Error('Arquivo ausente'); return createHash('sha256').update(bytes).digest('hex'); },
    attachmentKey(key) { return `attachment:${key}`; },
    async copyAttachment(source, key) { if (files.has(`attachment:${key}`)) throw new Error('Arquivo já existe');
      const file = files.get(source); if (!file) throw new Error('Arquivo ausente'); files.set(`attachment:${key}`, new Uint8Array(file)); },
    async removeAttachment(key) { files.delete(`attachment:${key}`); },
    async dispose(key) { if (temporary.delete(key)) files.delete(key); },
    async pick() { return selected ? { key: selected, name: 'backup.zip' } : null; },
    async save() { return 'saved'; },
  };
  return { io, files, temporary, select(key: string) { selected = key; },
    asset(key: string, value: Uint8Array) { files.set(io.attachmentKey(key), new Uint8Array(value)); },
    source(value: Uint8Array) { const key = `source:${++serial}`; files.set(key, value); return key; } };
}
