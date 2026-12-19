import { randomUUID } from 'expo-crypto';
import type { BackupData } from '@/data/backupFormat';
import { readNoteDocument, textNoteDocument, type NoteBlock } from '@/types/noteDocument';
import type { BackupIO } from './backupFiles.types';

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function notePdfImageIds(data: BackupData): Set<string> {
  const ids = new Set<string>();
  function visit(blocks: NoteBlock[]) {
    for (const block of blocks) {
      if (block.type === 'imageAttachment') ids.add(block.props.attachmentId);
      visit(block.children);
    }
  }
  for (const note of data.tables.subject_notes) if (typeof note.document_json === 'string') visit(readNoteDocument(note.document_json).blocks);
  return ids;
}

function inlineHtml(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content.map((part) => {
    if (part.type === 'link') {
      const text = inlineHtml(part.content);
      return /^https?:\/\//i.test(part.href) ? `<a href="${escapeHtml(part.href)}">${text}</a>` : text;
    }
    let text = escapeHtml(part.text).replace(/\n/g, '<br>');
    if (part.styles?.code) text = `<code>${text}</code>`;
    if (part.styles?.bold) text = `<strong>${text}</strong>`;
    if (part.styles?.italic) text = `<em>${text}</em>`;
    if (part.styles?.underline) text = `<u>${text}</u>`;
    if (part.styles?.strike) text = `<s>${text}</s>`;
    return text;
  }).join('');
}

async function dataUri(io: BackupIO, key: string, mime: string): Promise<string> {
  let binary = '';
  for await (const bytes of io.read(key)) {
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chunks: string[] = [];
  for (let start = 0; start < binary.length; start += 12288) {
    let encoded = '';
    const end = Math.min(binary.length, start + 12288);
    for (let i = start; i < end; i += 3) {
      const a = binary.charCodeAt(i); const b = binary.charCodeAt(i + 1); const c = binary.charCodeAt(i + 2);
      encoded += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)]
        + (Number.isNaN(b) ? '=' : alphabet[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)])
        + (Number.isNaN(c) ? '=' : alphabet[c & 63]);
    }
    chunks.push(encoded);
  }
  return `data:${mime};base64,${chunks.join('')}`;
}

export async function renderNotePdfHtml(data: BackupData, sources: Map<string, string>, io: BackupIO): Promise<string> {
  let imageBytes = 0;
  const images = new Map<string, string>();
  const imageIds = notePdfImageIds(data);
  for (const asset of data.attachments) if (imageIds.has(asset.id)) {
    imageBytes += asset.byte_size;
    if (imageBytes > 50 * 1024 * 1024) throw new Error('As imagens ultrapassam o limite de 50 MB para gerar o PDF.');
    const key = sources.get(asset.id);
    if (!key) throw new Error('Uma imagem não está disponível neste aparelho.');
    images.set(asset.id, await dataUri(io, key, asset.mime_type));
  }
  function blocksHtml(blocks: NoteBlock[]): string {
    let number = 0;
    return blocks.map((block) => {
      if (block.type !== 'numberedListItem') number = 0;
      let content = '';
      switch (block.type) {
        case 'imageAttachment': content = `<figure><img src="${escapeHtml(images.get(block.props.attachmentId) ?? '')}" alt="${escapeHtml(block.props.name)}"><figcaption>${escapeHtml(block.props.name)}</figcaption></figure>`; break;
        case 'fileAttachment': content = `<p class="file">Arquivo anexado: ${escapeHtml(block.props.name)}</p>`; break;
        case 'heading': { const level = Math.min(3, Math.max(1, Number(block.props.level))); content = `<h${level + 1}>${inlineHtml(block.content)}</h${level + 1}>`; break; }
        case 'table': content = `<table>${block.content.rows.map((row) => `<tr>${row.cells.map((cell) => {
          const value = Array.isArray(cell) ? cell : cell.content;
          const props = Array.isArray(cell) ? undefined : cell.props;
          return `<td${props?.colspan && props.colspan > 1 ? ` colspan="${props.colspan}"` : ''}${props?.rowspan && props.rowspan > 1 ? ` rowspan="${props.rowspan}"` : ''}>${inlineHtml(value)}</td>`;
        }).join('')}</tr>`).join('')}</table>`; break;
        case 'divider': content = '<hr>'; break;
        case 'codeBlock': content = `<pre>${inlineHtml(block.content)}</pre>`; break;
        case 'quote': content = `<blockquote>${inlineHtml(block.content)}</blockquote>`; break;
        case 'callout': content = `<aside>${inlineHtml(block.content)}</aside>`; break;
        case 'checkListItem': content = `<p>${block.props.checked ? '☑' : '☐'} ${inlineHtml(block.content)}</p>`; break;
        case 'bulletListItem': content = `<p>• ${inlineHtml(block.content)}</p>`; break;
        case 'numberedListItem': content = `<p>${++number}. ${inlineHtml(block.content)}</p>`; break;
        case 'toggleListItem': content = `<p>▸ ${inlineHtml(block.content)}</p>`; break;
        default: content = `<p>${inlineHtml(block.content)}</p>`;
      }
      return content + (block.children.length ? `<div class="children">${blocksHtml(block.children)}</div>` : '');
    }).join('');
  }
  const pages = data.tables.subject_notes.map((note) => {
    const document = typeof note.document_json === 'string' ? readNoteDocument(note.document_json) : textNoteDocument(String(note.content), randomUUID);
    return `<section><h1>${escapeHtml(note.title)}</h1>${blocksHtml(document.blocks)}</section>`;
  }).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>@page{margin:20mm}body{font:15px/1.5 sans-serif;color:#202124}h1{font-size:26px}h2,h3,h4{break-after:avoid}p{margin:.5em 0;white-space:pre-wrap}.children{margin-left:1.2em}img{max-width:100%;max-height:650px;object-fit:contain}figure{margin:1em 0;break-inside:avoid}figcaption,.file{font-size:12px;color:#555}table{border-collapse:collapse;width:100%;margin:1em 0;table-layout:fixed}td{border:1px solid #bbb;padding:6px;overflow-wrap:anywhere}pre{white-space:pre-wrap;background:#f2f2f2;padding:12px}blockquote{border-left:3px solid #777;padding-left:12px;margin-left:0}aside{background:#f2f4f7;padding:12px}section+section{break-before:page}</style></head><body>${pages}</body></html>`;
}
