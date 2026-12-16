import type { Block, BlockConfig, DefaultBlockSchema } from '@blocknote/core';

export const noteBlockTypes = [
  'paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem',
  'toggleListItem', 'quote', 'callout', 'divider', 'codeBlock',
] as const;

type NoteBlockSchema = Pick<DefaultBlockSchema, Exclude<typeof noteBlockTypes[number], 'callout'>>
  & { callout: BlockConfig<'callout', Record<never, never>, 'inline'> };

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
  return (block.content ?? []).map((part) => part.type === 'text'
    ? part.text
    : part.content.map((run) => run.text).join('')).join('');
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
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol);
  } catch {
    return false;
  }
}

function isTextRun(value: unknown): boolean {
  return isRecord(value) && value.type === 'text' && typeof value.text === 'string' && isRecord(value.styles);
}

function hasValidContent(block: Record<string, unknown>): boolean {
  if (block.type === 'codeBlock') return Array.isArray(block.content) && block.content.every(isTextRun);
  if (block.type === 'divider') return block.content === undefined;
  return Array.isArray(block.content) && block.content.every((item: unknown) =>
    isTextRun(item) || (isRecord(item) && item.type === 'link'
      && typeof item.href === 'string' && isNoteLink(item.href)
      && Array.isArray(item.content) && item.content.every(isTextRun)));
}
