import type { Block, BlockConfig, DefaultBlockSchema } from '@blocknote/core';
import { attachmentBlockProps, imageMimeTypes, MAX_FILE_BYTES } from './noteAttachments';

export const noteBlockTypes = [
  'paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem',
  'toggleListItem', 'quote', 'callout', 'divider', 'codeBlock', 'imageAttachment', 'fileAttachment',
  'table',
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
  if (block.type === 'table') return block.content.rows.map((row) => row.cells.map((cell) =>
    inlineText(Array.isArray(cell) ? cell : cell.content)).join('\t')).join('\n');
  return inlineText(block.content ?? []);
}

function inlineText(content: NonNullable<Extract<NoteBlock, { type: 'paragraph' }>['content']>): string {
  return content.map((part) => part.type === 'text'
    ? part.text
    : part.content.map((run) => run.text).join('')).join('');
}

/** Includes both current table cells and the older inline-array cell shape. */
export function noteInlineContents(block: NoteBlock) {
  if (block.type === 'table') return block.content.rows.flatMap((row) =>
    row.cells.map((cell) => Array.isArray(cell) ? cell : cell.content));
  return [block.content ?? []];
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
      for (const part of noteInlineContents(block).flat()) {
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
  if (block.type === 'table') return hasValidTable(block.content);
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
  return hasValidInlineContent(block.content);
}

function hasValidInlineContent(content: unknown): boolean {
  return Array.isArray(content) && content.every((item: unknown) =>
    isTextRun(item) || (isRecord(item) && item.type === 'link'
      && typeof item.href === 'string' && isNoteLink(item.href)
      && Array.isArray(item.content) && item.content.every(isTextRun)));
}

function hasValidTable(content: unknown): boolean {
  if (!isRecord(content) || content.type !== 'tableContent' || !Array.isArray(content.rows)
    || !Array.isArray(content.columnWidths) || !content.rows.length || !content.columnWidths.length) return false;
  const rows = content.rows;
  const width = content.columnWidths.length;
  // Bound grid validation before allocating occupancy arrays for pasted/remote data.
  if (rows.length * width > 10_000 || !content.columnWidths.every((value) =>
    value == null || (typeof value === 'number' && Number.isFinite(value) && value > 0))) return false;
  for (const [key, maximum] of [['headerRows', rows.length], ['headerCols', width]] as const) {
    const value = content[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maximum)) return false;
  }
  const occupied = Array.from({ length: rows.length }, () => Array<boolean>(width).fill(false));
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!isRecord(row) || !Array.isArray(row.cells)) return false;
    let column = 0;
    for (const cell of row.cells) {
      while (occupied[r][column]) column++;
      let colspan = 1, rowspan = 1;
      if (Array.isArray(cell)) {
        if (!hasValidInlineContent(cell)) return false;
      } else {
        if (!isRecord(cell) || cell.type !== 'tableCell' || !isRecord(cell.props)
          || !hasValidInlineContent(cell.content)) return false;
        const props = cell.props;
        if (typeof props.backgroundColor !== 'string' || typeof props.textColor !== 'string'
          || !['left', 'center', 'right', 'justify'].includes(String(props.textAlignment))) return false;
        for (const key of ['colspan', 'rowspan']) {
          if (props[key] !== undefined && (typeof props[key] !== 'number'
            || !Number.isInteger(props[key]) || (props[key] as number) < 1)) return false;
        }
        colspan = (props.colspan as number | undefined) ?? 1;
        rowspan = (props.rowspan as number | undefined) ?? 1;
      }
      if (column + colspan > width || r + rowspan > rows.length) return false;
      for (let y = r; y < r + rowspan; y++) for (let x = column; x < column + colspan; x++) {
        if (occupied[y][x]) return false;
        occupied[y][x] = true;
      }
      column += colspan;
    }
    if (!occupied[r].every(Boolean)) return false;
  }
  return true;
}
