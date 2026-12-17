export interface AttachmentTransferIO {
  size(key: string): Promise<number | null>;
  read(key: string): Promise<Uint8Array<ArrayBuffer>>;
  write(key: string, bytes: Uint8Array<ArrayBuffer>, mimeType: string): Promise<void>;
}
