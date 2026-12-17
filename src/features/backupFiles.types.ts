export type BinaryWriter = { key: string; write: (data: Uint8Array) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> };
export type BackupIO = {
  create: (label: string) => Promise<BinaryWriter>;
  read: (key: string) => AsyncIterable<Uint8Array>;
  size: (key: string) => Promise<number>;
  hash: (key: string) => Promise<string>;
  attachmentKey: (key: string) => string;
  copyAttachment: (source: string, storageKey: string, mimeType?: string) => Promise<void>;
  removeAttachment: (storageKey: string) => Promise<void>;
  dispose: (key: string) => Promise<void>;
  pick: () => Promise<{ key: string; name: string } | null>;
  save: (key: string, name: string) => Promise<'saved' | 'confirm' | 'cancelled'>;
};
