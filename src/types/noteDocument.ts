import type { Block, BlockConfig, DefaultBlockSchema } from '@blocknote/core';
import { attachmentBlockProps, imageMimeTypes, MAX_FILE_BYTES } from './noteAttachments';

export const noteBlockTypes = [
  'paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem',
  'toggleListItem', 'quote', 'callout', 'divider', 'codeBlock', 'imageAttachment', 'fileAttachment',
] as const;

type NoteBlockSchema = Pick<DefaultBlockSchema, Exclude<typeof noteBlockTypes[number], 'callout' | 'imageAttachment' | 'fileAttachment'>>
  & { callout: BlockConfig<'callout', Record<never, never>, 'inline'>;
    imageAttachment: BlockConfig<'imageAttachment', typeof attachmentBlockProps, 'none'>;
    fileAttachment: BlockConfig<'fileAttachment', typeof attachmentBlockProps, 'none'> };

export type NoteBlock = Block<NoteBlockSchema>;
export type NoteDocument = { version: 1; blocks: NoteBlock[] };

export function textNoteDocument(text: string, createId: () => string): NoteDocument {
  return {
    version: 1,
    blocks: text.split(/\r\n|\r|\n/).map((line) => ({
      id: createId(),
      type: 'paragraph',
      props: { backgroundColor: 'default', textColor: 'default', textAlignment: 'left' },
      content: line ? [{ type: 'text', text: line, styles: {} }] : [],
      children: [],
    })),
  };
}

export function noteDocumentText(document: NoteDocument): string {
  function lines(blocks: NoteBlock[]): string[] {
    return blocks.flatMap((block) => {
      return [noteBlockText(block), ...lines(block.children)];
    });
  }
  return lines(document.blocks).join('\n');
}

export function noteBlockText(block: NoteBlock): string {
  if (block.type === 'imageAttachment' || block.type === 'fileAttachment') return block.props.name;
  return (block.content ?? []).map((part) => part.type === 'text'
    ? part.text
    : part.content.map((run) => run.text).join('')).join('');
}

export function noteAttachmentIds(document: NoteDocument): Set<string> {
  const ids = new Set<string>();
  function visit(blocks: NoteBlock[]) {
    for (const block of blocks) {
      if (block.type === 'imageAttachment' || block.type === 'fileAttachment') ids.add(block.props.attachmentId);
      visit(block.children);
    }
  }
  visit(document.blocks);
  return ids;
}

export type NoteHeading = { id: string; title: string; level: number };

export function noteHeadings(document: NoteDocument): NoteHeading[] {
  function headings(blocks: NoteBlock[]): NoteHeading[] {
    return blocks.flatMap((block) => {
      const title = noteBlockText(block).trim();
      const current = block.type === 'heading' && title
        ? [{ id: block.id, title, level: block.props.level }] : [];
      return [...current, ...headings(block.children)];
    });
  }
  return headings(document.blocks);
}

export function linkedNoteIds(document: NoteDocument): Set<string> {
  const targets = new Set<string>();
  function visit(blocks: NoteBlock[]) {
    for (const block of blocks) {
      for (const part of block.content ?? []) {
        if (part.type === 'link') {
          const id = internalNoteId(part.href);
          if (id) targets.add(id);
        }
      }
      visit(block.children);
    }
  }
  visit(document.blocks);
  return targets;
}

export function noteHasContent(document: NoteDocument): boolean {
  return document.blocks.some((block) => block.type !== 'paragraph' || block.children.length > 0)
    || Boolean(noteDocumentText(document).trim());
}

export function readNoteDocument(value: string): NoteDocument {
  const document: unknown = JSON.parse(value);
  if (!isRecord(document) || document.version !== 1 || !Array.isArray(document.blocks)) {
    throw new Error('Este formato de anotação não é compatível com esta versão do app.');
  }
  const ids = new Set<string>();
  const blocks: unknown[] = [...document.blocks];
  while (blocks.length > 0) {
    const block = blocks.pop();
    if (!isRecord(block) || typeof block.id !== 'string' || !block.id || ids.has(block.id)
      || !noteBlockTypes.some((type) => type === block.type)
      || !isRecord(block.props) || !Array.isArray(block.children) || !hasValidContent(block)) {
      throw new Error('Não foi possível ler os blocos desta anotação.');
    }
    ids.add(block.id);
    for (const child of block.children) blocks.push(child);
  }
  return document as NoteDocument;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNoteLink(href: string): boolean {
  if (internalNoteId(href)) return true;
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol);
  } catch {
    return false;
  }
}

export function noteLink(id: string): string {
  return `meucronograma://notes/${encodeURIComponent(id)}`;
}

export function internalNoteId(href: string): string | null {
  const match = /^meucronograma:\/\/notes\/([a-zA-Z0-9_-]+)$/.exec(href);
  return match?.[1] ?? null;
}

function isTextRun(value: unknown): boolean {
  return isRecord(value) && value.type === 'text' && typeof value.text === 'string' && isRecord(value.styles);
}

function hasValidContent(block: Record<string, unknown>): boolean {
  if (block.type === 'imageAttachment' || block.type === 'fileAttachment') {
    const props = block.props;
    return block.content === undefined && isRecord(props)
      && typeof props.attachmentId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(props.attachmentId)
      && typeof props.name === 'string' && props.name.trim().length > 0 && props.name.length <= 255
      && typeof props.mimeType === 'string' && props.mimeType.length <= 255
      && typeof props.size === 'number' && Number.isSafeInteger(props.size) && props.size >= 0 && props.size <= MAX_FILE_BYTES
      && (block.type !== 'imageAttachment' || imageMimeTypes.includes(props.mimeType));
  }
  if (block.type === 'codeBlock') return Array.isArray(block.content) && block.content.every(isTextRun);
  if (block.type === 'divider') return block.content === undefined;
  return Array.isArray(block.content) && block.content.every((item: unknown) =>
    isTextRun(item) || (isRecord(item) && item.type === 'link'
      && typeof item.href === 'string' && isNoteLink(item.href)
      && Array.isArray(item.content) && item.content.every(isTextRun)));
}
