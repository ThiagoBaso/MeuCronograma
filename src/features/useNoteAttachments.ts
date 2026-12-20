import { useCallback, useRef, useState } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { getNoteAttachment, registerNoteAttachment } from '@/data/noteAttachments';
import { attachmentStorageKey, imageMimeTypes, MAX_IMAGE_BYTES, type AttachmentKind, type AttachmentDescriptor, type AttachmentPresentation } from '@/types/noteAttachments';
import { pickAttachment, persistAttachment, removeImportedAttachment, imageAttachmentSource, openAttachmentFile } from './noteAttachmentFiles';

// Only absent local metadata/bytes can be repaired by downloading attachments.
async function withLocalRecovery<T>(operation: () => Promise<T>, recover?: () => Promise<void>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    const missing = error instanceof Error && (
      error.message === 'Este arquivo não está disponível neste aparelho.' ||
      error.message === 'A cópia local deste arquivo não foi encontrada.'
    );
    if (!missing || !recover) throw error;
    try { await recover(); }
    catch { throw error; }
    return operation();
  }
}

export function useNoteAttachments(db: SQLiteDatabase, ownerId: string, ensureNoteId?: () => Promise<string | undefined>, recover?: () => Promise<void>) {
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const onPickAttachment = useCallback(async (kind: AttachmentKind): Promise<AttachmentDescriptor | null> => {
    if (!ensureNoteId || importingRef.current) return null;
    importingRef.current = true;
    setImporting(true);
    try {
      const selected = await pickAttachment(kind);
      if (!selected) return null;
      const noteId = await ensureNoteId();
      if (!noteId) throw new Error('Salve a anotação antes de adicionar o arquivo. Seu texto foi preservado.');
      const id = randomUUID();
      const storageKey = attachmentStorageKey(id, selected.name);
      let copied = false;
      try {
        await persistAttachment(storageKey, selected);
        copied = true;
        await registerNoteAttachment(db, ownerId, { id, noteId, storageKey,
          name: selected.name, mimeType: selected.mimeType, size: selected.size });
      } catch (error) {
        if (copied) await removeImportedAttachment(storageKey).catch(() => undefined);
        throw error;
      }
      return { id, name: selected.name, mimeType: selected.mimeType, size: selected.size };
    } finally { importingRef.current = false; setImporting(false); }
  }, [db, ownerId, ensureNoteId]);

  const onResolveAttachment = useCallback(async (id: string, imagePreview = false): Promise<AttachmentPresentation> => {
    async function resolve() {
      const file = await getNoteAttachment(db, ownerId, id);
      if (imagePreview && file.size > MAX_IMAGE_BYTES) throw new Error('Esta imagem é muito grande para a prévia. Abra o arquivo para visualizá-la.');
      return { id: file.id, name: file.name, mimeType: file.mimeType, size: file.size,
        ...(imagePreview && imageMimeTypes.includes(file.mimeType) ? { src: await imageAttachmentSource(file.storageKey, file.mimeType) } : {}) };
    }
    return withLocalRecovery(resolve, recover);
  }, [db, ownerId, recover]);

  const onOpenAttachment = useCallback(async (id: string): Promise<void> => {
    async function open() {
      const file = await getNoteAttachment(db, ownerId, id);
      await openAttachmentFile(file.storageKey, file.mimeType, file.name);
    }
    await withLocalRecovery(open, recover);
  }, [db, ownerId, recover]);
  return { importing, onPickAttachment, onResolveAttachment, onOpenAttachment };
}
