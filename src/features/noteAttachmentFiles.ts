import { Directory, File, Paths } from 'expo-file-system';
import { getDocumentAsync } from 'expo-document-picker';
import { Platform } from 'react-native';
import { assertAttachmentStorageKey, attachmentMimeType, imageMimeTypes, validateAttachment, type AttachmentKind } from '@/types/noteAttachments';
import type { PickedAttachment } from './noteAttachmentFiles.types';

function localFile(key: string): File {
  assertAttachmentStorageKey(key);
  return new File(Paths.document, 'note-attachments', key);
}

export async function pickAttachment(kind: AttachmentKind): Promise<PickedAttachment | null> {
  // Android grants access to the content URI. In Expo Go, the picker's shared
  // cache is outside the experience sandbox; copy from the grant into our own directory.
  const result = await getDocumentAsync({ type: kind === 'image' ? imageMimeTypes : '*/*', copyToCacheDirectory: Platform.OS !== 'android', multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const source = new File(asset.uri);
  if (!source.exists) throw new Error('Não foi possível ler o arquivo selecionado.');
  const mimeType = attachmentMimeType(asset.name, asset.mimeType);
  const size = source.size;
  validateAttachment(asset.name, mimeType, size, kind);
  return { name: asset.name, mimeType, size, sourceUri: asset.uri };
}

export async function persistAttachment(key: string, selected: PickedAttachment): Promise<void> {
  if (!selected.sourceUri) throw new Error('Não foi possível copiar o arquivo selecionado.');
  new Directory(Paths.document, 'note-attachments').create({ intermediates: true, idempotent: true });
  const destination = localFile(key);
  if (destination.exists) throw new Error('Já existe uma cópia com este identificador. Tente importar novamente.');
  try {
    await new File(selected.sourceUri).copy(destination);
    if (!destination.exists || destination.size !== selected.size) throw new Error('A cópia do arquivo não foi concluída. Tente novamente.');
  } catch (error) {
    if (destination.exists) destination.delete();
    throw error;
  }
}

export async function imageAttachmentSource(key: string, mimeType: string): Promise<string> {
  const file = localFile(key);
  if (!file.exists) throw new Error('A cópia local deste arquivo não foi encontrada.');
  if (!imageMimeTypes.includes(mimeType)) throw new Error('Este arquivo não possui prévia de imagem.');
  return `data:${mimeType};base64,${await file.base64()}`;
}

export async function openAttachmentFile(key: string, mimeType: string, name: string): Promise<void> {
  const file = localFile(key);
  if (!file.exists) throw new Error('A cópia local deste arquivo não foi encontrada.');
  if (!await file.canPreview({ mimeType })) throw new Error('Não há um aplicativo disponível para abrir este tipo de arquivo.');
  await file.preview({ mimeType, title: name });
}

// Only used to roll back a failed import of a newly generated key, never a saved block.
export async function removeImportedAttachment(key: string): Promise<void> {
  const file = localFile(key);
  if (file.exists) file.delete();
}
