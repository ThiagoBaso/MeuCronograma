import { noteBlockText, type NoteBlock, type NoteDocument } from './noteDocument';

export function noteCopyText(title: string, document: NoteDocument): string {
  function visit(blocks: NoteBlock[]): string[] {
    return blocks.flatMap((block) => {
      const line = block.type === 'imageAttachment' ? `[Imagem: ${block.props.name}]`
        : block.type === 'fileAttachment' ? `[Arquivo: ${block.props.name}]`
          : block.type === 'table' ? '[Tabela]'
            : noteBlockText(block);
      return [line, ...visit(block.children)];
    });
  }
  return [title.trim(), visit(document.blocks).join('\n').trim()].filter(Boolean).join('\n\n');
}
