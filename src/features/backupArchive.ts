import { Unzip, UnzipInflate, Zip, ZipPassThrough, strFromU8, strToU8 } from 'fflate';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { backupHash, MAX_BACKUP_BYTES, MAX_BACKUP_FILES, MAX_MANIFEST_BYTES, record, validateBackupData,
  type BackupData, type BackupEnvelope } from '@/data/backupFormat';
import type { BackupIO, BinaryWriter } from './backupFiles.types';

export const hashBackupText = (text: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, text);
export type BackupJob = { check: () => void; progress: (message: string, options?: { cancelable: boolean }) => void };
export class BackupCancelledError extends Error {
  constructor() { super('Operação cancelada.'); this.name = 'BackupCancelledError'; }
}
export const silentBackupJob: BackupJob = { check() {}, progress() {} };

export async function writeBackupArchive(io: BackupIO, data: BackupData, sources: Map<string, string>, job = silentBackupJob, format: BackupEnvelope['format'] = 'meucronograma.backup') {
  validateBackupData(data);
  const sha256 = await hashBackupText(JSON.stringify(data));
  const envelope: BackupEnvelope = { format, version: 1, data, sha256 };
  const manifest = strToU8(JSON.stringify(envelope));
  if (manifest.length > MAX_MANIFEST_BYTES) throw new Error('O conteúdo das anotações ultrapassa o limite de 32 MB deste formato de backup.');
  const output = await io.create('backup.zip');
  let pending = Promise.resolve();
  let total = 0;
  let failure: Error | undefined;
  const zip = new Zip((error, chunk) => {
    if (error) { failure = error; return; }
    total += chunk.length;
    if (total > MAX_BACKUP_BYTES) { failure = new Error('O backup ultrapassa o limite de 512 MB.'); return; }
    pending = pending.then(() => output.write(chunk));
    void pending.catch(() => undefined);
  });
  const flush = async () => { await pending; if (failure) throw failure; job.check(); };
  try {
    const manifestFile = new ZipPassThrough('manifest.json');
    zip.add(manifestFile); manifestFile.push(manifest, true); await flush();
    for (let index = 0; index < data.attachments.length; index++) {
      const asset = data.attachments[index];
      job.progress(`Incluindo anexos: ${index + 1} de ${data.attachments.length}`);
      const source = sources.get(asset.id);
      if (!source) throw new Error('O backup não contém todos os arquivos necessários.');
      const file = new ZipPassThrough(`attachments/${asset.id}`);
      zip.add(file);
      for await (const chunk of io.read(source)) { job.check(); file.push(chunk); await flush(); }
      file.push(new Uint8Array(), true); await flush();
    }
    zip.end(); await flush(); await output.close();
    return { key: output.key, fingerprint: sha256 };
  } catch (error) { zip.terminate(); await pending.catch(() => undefined); await output.abort().catch(() => undefined); throw error; }
}

function verifyZipEnd(tail: Uint8Array, size: number, entries: number) {
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  for (let i = tail.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) !== 0x06054b50 || i + 22 + view.getUint16(i + 20, true) !== tail.length) continue;
    if (view.getUint16(i + 4, true) !== 0 || view.getUint16(i + 6, true) !== 0
      || view.getUint16(i + 8, true) !== entries || view.getUint16(i + 10, true) !== entries
      || view.getUint32(i + 12, true) + view.getUint32(i + 16, true) !== size - tail.length + i) break;
    return;
  }
  throw new Error('O arquivo ZIP está incompleto ou corrompido.');
}

export async function readBackupArchive(io: BackupIO, source: string, job = silentBackupJob, format: BackupEnvelope['format'] = 'meucronograma.backup') {
  const sourceSize = await io.size(source);
  if (sourceSize > MAX_BACKUP_BYTES || sourceSize < 22) throw new Error('Escolha um backup completo de até 512 MB.');
  let data: BackupData | undefined;
  let fingerprint = '';
  let pending = Promise.resolve();
  let total = 0;
  let input = 0;
  let tail = new Uint8Array();
  const seen = new Set<string>();
  const finished = new Set<string>();
  const writers: BinaryWriter[] = [];
  const assets = new Map<string, string>();
  let aborted = false;
  const enqueue = (work: () => Promise<void>) => { pending = pending.then(async () => { if (!aborted) await work(); }); void pending.catch(() => undefined); };
  const drain = async () => { let previous; do { previous = pending; await previous; } while (previous !== pending); job.check(); };
  const unzip = new Unzip((file) => {
    if (seen.has(file.name) || seen.size > MAX_BACKUP_FILES || (file.compression !== 0 && file.compression !== 8)) throw new Error('O backup contém entradas duplicadas ou não suportadas.');
    seen.add(file.name);
    if (file.name === 'manifest.json') {
      if (seen.size !== 1) throw new Error('O arquivo não está no formato de backup do MeuCronograma.');
      if (file.originalSize !== undefined && file.originalSize > MAX_MANIFEST_BYTES) throw new Error('O conteúdo do backup ultrapassa o limite permitido.');
      const chunks: Uint8Array[] = [];
      let length = 0;
      file.ondata = (error, chunk, final) => {
        if (error) throw error;
        length += chunk.length; total += chunk.length;
        if (length > MAX_MANIFEST_BYTES) { file.terminate(); throw new Error('O conteúdo do backup ultrapassa o limite permitido.'); }
        chunks.push(chunk);
        if (final) enqueue(async () => {
          const bytes = new Uint8Array(length); let offset = 0;
          for (const part of chunks) { bytes.set(part, offset); offset += part.length; }
          const envelope: unknown = JSON.parse(strFromU8(bytes));
          if (!record(envelope) || envelope.format !== format || envelope.version !== 1 || !backupHash(envelope.sha256)) throw new Error('Este arquivo não é compatível com esta importação do MeuCronograma.');
          fingerprint = await hashBackupText(JSON.stringify(envelope.data));
          if (fingerprint !== envelope.sha256) throw new Error('O conteúdo do backup está corrompido.');
          data = validateBackupData(envelope.data);
          finished.add(file.name);
        });
      };
      file.start();
      return;
    }
    const id = /^attachments\/([a-zA-Z0-9_-]{1,200})$/.exec(file.name)?.[1];
    if (!id) throw new Error('O backup contém um endereço de arquivo inválido.');
    let length = 0;
    let writer: BinaryWriter;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      length += chunk.length; total += chunk.length;
      const expected = data?.attachments.find((asset) => asset.id === id);
      if (!expected || length > expected.byte_size || total > MAX_BACKUP_BYTES) { file.terminate(); throw new Error('O tamanho de um dos arquivos do backup é inválido.'); }
      enqueue(async () => {
        await writer.write(chunk);
        if (final) {
          await writer.close();
          if (length !== expected.byte_size || await io.hash(writer.key) !== expected.sha256) throw new Error(`O arquivo ${expected.name} está incompleto ou corrompido.`);
          assets.set(id, writer.key); finished.add(file.name);
          job.progress(`Conferindo anexos: ${assets.size} de ${data!.attachments.length}`);
        }
      });
    };
    enqueue(async () => {
      const expected = data?.attachments.find((asset) => asset.id === id);
      if (!expected || (file.originalSize !== undefined && file.originalSize !== expected.byte_size)) throw new Error('O backup contém um anexo inesperado.');
      writer = await io.create(`asset-${id}`); writers.push(writer); file.start();
    });
  });
  unzip.register(UnzipInflate);
  try {
    for await (const chunk of io.read(source)) {
      job.check(); input += chunk.length;
      if (input > MAX_BACKUP_BYTES) throw new Error('O backup ultrapassa o limite permitido.');
      const next = new Uint8Array(Math.min(65557, tail.length + chunk.length));
      const combined = new Uint8Array(tail.length + chunk.length); combined.set(tail); combined.set(chunk, tail.length);
      next.set(combined.subarray(combined.length - next.length)); tail = next;
      unzip.push(chunk); await drain();
    }
    unzip.push(new Uint8Array(), true); await drain();
    verifyZipEnd(tail, input, seen.size);
    if (!data || assets.size !== data.attachments.length || seen.size !== finished.size) throw new Error('O backup está incompleto. Nenhum dado foi restaurado.');
    return { data, fingerprint, assets, dispose: async () => { for (const writer of writers) await io.dispose(writer.key); } };
  } catch (error) {
    aborted = true;
    let previous; do { previous = pending; await previous.catch(() => undefined); } while (previous !== pending);
    for (const writer of writers) await writer.abort().catch(() => undefined);
    if (error instanceof SyntaxError || (error && typeof error === 'object' && 'code' in error)) throw new Error('O arquivo ZIP está danificado ou não é um backup compatível.');
    throw error;
  }
}
