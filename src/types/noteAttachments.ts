export type AttachmentKind = 'image' | 'file';
export type AttachmentDescriptor = { id: string; name: string; mimeType: string; size: number };
export type AttachmentPresentation = AttachmentDescriptor & { src?: string };

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const imageMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
export const attachmentBlockProps = {
  attachmentId: { default: '' }, name: { default: '' }, mimeType: { default: '' }, size: { default: 0 },
} as const;

export function attachmentMimeType(name: string, reported?: string): string {
  const known: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv' };
  const type = reported?.toLowerCase().split(';')[0].trim();
  return type && type !== 'application/octet-stream' ? type : known[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

export function validateAttachment(name: string, mimeType: string, size: number, kind: AttachmentKind): void {
  if (!name.trim() || name.length > 255 || /[\u0000-\u001f]/.test(name)) throw new Error('O nome deste arquivo não é válido.');
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('Não foi possível verificar o tamanho do arquivo.');
  if (kind === 'image' && !imageMimeTypes.includes(mimeType)) throw new Error('Escolha uma imagem JPG, PNG, WebP, GIF ou AVIF.');
  if (size > (kind === 'image' ? MAX_IMAGE_BYTES : MAX_FILE_BYTES)) {
    throw new Error(kind === 'image' ? 'A imagem deve ter até 10 MB.' : 'O arquivo deve ter até 25 MB.');
  }
}

export function attachmentStorageKey(id: string, name: string): string {
  const extension = /\.([a-zA-Z0-9]{1,12})$/.exec(name)?.[1].toLowerCase();
  return `${id}${extension ? `.${extension}` : ''}`;
}

export function assertAttachmentStorageKey(key: string): void {
  if (!/^[a-zA-Z0-9_-]{1,100}(\.[a-z0-9]{1,12})?$/.test(key)) throw new Error('O endereço local do arquivo não é válido.');
}

export function formatAttachmentSize(size: number): string {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${Math.ceil(size / 1024)} KB` : `${(size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
