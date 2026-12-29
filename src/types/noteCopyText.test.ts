import { noteCopyText } from './noteCopyText';
import { textNoteDocument, type NoteBlock } from './noteDocument';

it('copies current text in order and marks images, files and tables without copying their bytes', () => {
  let id = 0;
  const document = textNoteDocument('Introdução', () => String(++id));
  document.blocks.push(
    { id: 'image', type: 'imageAttachment', props: { attachmentId: 'a', name: 'Gráfico.png', mimeType: 'image/png', size: 12 }, content: undefined, children: [] } as NoteBlock,
    { id: 'table', type: 'table', content: { rows: [] }, props: {}, children: [] } as unknown as NoteBlock,
    { id: 'file', type: 'fileAttachment', props: { attachmentId: 'b', name: 'Resumo.pdf', mimeType: 'application/pdf', size: 12 }, content: undefined, children: [] } as NoteBlock,
  );
  expect(noteCopyText('Aula 1', document)).toBe('Aula 1\n\nIntrodução\n[Imagem: Gráfico.png]\n[Tabela]\n[Arquivo: Resumo.pdf]');
});
