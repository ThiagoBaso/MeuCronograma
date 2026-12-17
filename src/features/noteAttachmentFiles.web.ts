import { assertAttachmentStorageKey, attachmentMimeType, imageMimeTypes, validateAttachment, type AttachmentKind } from '@/types/noteAttachments';
import type { PickedAttachment } from './noteAttachmentFiles.types';

let database: Promise<IDBDatabase> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('meucronograma-note-files', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('files'); };
    request.onerror = () => reject(new Error('Não foi possível acessar os arquivos deste navegador.'));
    request.onblocked = () => reject(new Error('Feche outras abas do aplicativo e tente novamente.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

export function pickAttachment(kind: AttachmentKind): Promise<PickedAttachment | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = kind === 'image' ? imageMimeTypes.join(',') : '*/*';
    input.style.display = 'none';
    input.setAttribute('aria-label', kind === 'image' ? 'Selecionar imagem' : 'Selecionar arquivo');
    document.body.appendChild(input);
    input.addEventListener('cancel', () => { input.remove(); resolve(null); }, { once: true });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) { resolve(null); return; }
      try {
        const mimeType = attachmentMimeType(file.name, file.type);
        validateAttachment(file.name, mimeType, file.size, kind);
        resolve({ name: file.name, mimeType, size: file.size, blob: new Blob([file], { type: mimeType }) });
      } catch (error) { reject(error); }
    }, { once: true });
    // This must run within the original click, before any asynchronous database work.
    input.click();
  });
}

export async function persistAttachment(key: string, selected: PickedAttachment): Promise<void> {
  assertAttachmentStorageKey(key);
  if (!selected.blob || selected.blob.size !== selected.size) throw new Error('Não foi possível ler o arquivo selecionado.');
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('files', 'readwrite');
    transaction.objectStore('files').add(selected.blob, key);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new Error('Não foi possível guardar o arquivo. Verifique o espaço disponível no navegador.'));
    transaction.onerror = () => reject(new Error('Não foi possível guardar o arquivo neste navegador.'));
  });
}

export async function readBlob(key: string): Promise<Blob> {
  assertAttachmentStorageKey(key);
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('files', 'readonly').objectStore('files').get(key);
    request.onsuccess = () => request.result instanceof Blob ? resolve(request.result) : reject(new Error('A cópia local deste arquivo não foi encontrada.'));
    request.onerror = () => reject(new Error('Não foi possível ler o arquivo neste navegador.'));
  });
}

export async function imageAttachmentSource(key: string, mimeType: string): Promise<string> {
  if (!imageMimeTypes.includes(mimeType)) throw new Error('Este arquivo não possui prévia de imagem.');
  return URL.createObjectURL(await readBlob(key));
}

export async function openAttachmentFile(key: string, _mimeType: string, name: string): Promise<void> {
  const url = URL.createObjectURL(await readBlob(key));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function removeImportedAttachment(key: string): Promise<void> {
  assertAttachmentStorageKey(key);
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('files', 'readwrite');
    transaction.objectStore('files').delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}
