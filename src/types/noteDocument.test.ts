import { linkedNoteIds, noteBlockText, noteDocumentText, noteHasContent, noteLink, readNoteDocument, type NoteBlock, type NoteDocument } from './noteDocument';

function fixture(): NoteDocument {
  const cell = (text: string) => ({ type: 'tableCell' as const,
    props: { textAlignment: 'left' as const, backgroundColor: 'default', textColor: 'default' },
    content: [{ type: 'text' as const, text, styles: { bold: true } }] });
  const linked = cell('');
  const table: Extract<NoteBlock, { type: 'table' }> = { id: 'table', type: 'table', props: { textColor: 'default' }, children: [],
    content: { type: 'tableContent', columnWidths: [150, undefined], headerRows: 1,
      rows: [{ cells: [cell('Matéria'), cell('Resumo')] }, { cells: [cell('Biologia'), linked] }] } };
  table.content.rows[1].cells[1] = { ...linked, content: [{ type: 'link', href: noteLink('page'),
    content: [{ type: 'text', text: 'Citologia', styles: { italic: true } }] }] };
  return { version: 1, blocks: [table] };
}

it('round-trips formatted cells, indexes their text and finds internal links inside tables', () => {
  const document = readNoteDocument(JSON.stringify(fixture()));
  expect(noteDocumentText(document)).toBe('Matéria\tResumo\nBiologia\tCitologia');
  expect(noteBlockText(document.blocks[0])).toBe(noteDocumentText(document));
  expect(linkedNoteIds(document)).toEqual(new Set(['page']));
  expect(noteHasContent(document)).toBe(true);
  expect(JSON.stringify(document)).toBe(JSON.stringify(fixture()));
});

it('accepts legacy array cells and an empty table as meaningful saved content', () => {
  const table = fixture().blocks[0] as Extract<NoteBlock, { type: 'table' }>;
  table.content.rows = [{ cells: [[], []] }];
  table.content.headerRows = 0;
  const document = readNoteDocument(JSON.stringify({ version: 1, blocks: [table] }));
  expect(noteHasContent(document)).toBe(true);
  expect(noteDocumentText(document)).toBe('\t');
});

it('preserves pasted merged cells while rejecting an invalid span', () => {
  const raw = JSON.parse(JSON.stringify(fixture()));
  raw.blocks[0].content.rows[0].cells[0].props.colspan = 2;
  raw.blocks[0].content.rows[0].cells.pop();
  expect(() => readNoteDocument(JSON.stringify(raw))).not.toThrow();
  raw.blocks[0].content.rows[0].cells[0].props.rowspan = 3;
  expect(() => readNoteDocument(JSON.stringify(raw))).toThrow('blocos');
});

it.each(['script-link', 'ragged-row', 'missing-widths', 'negative-width', 'invalid-cell', 'invalid-header', 'oversized-grid'])(
  'rejects unsafe or malformed table data (%s) without mutating the original', (invalid) => {
    const raw = JSON.parse(JSON.stringify(fixture()));
    const content = raw.blocks[0].content;
    if (invalid === 'script-link') content.rows[1].cells[1].content[0].href = 'javascript:alert(1)';
    if (invalid === 'ragged-row') content.rows[1].cells.pop();
    if (invalid === 'missing-widths') delete content.columnWidths;
    if (invalid === 'negative-width') content.columnWidths[0] = -1;
    if (invalid === 'invalid-cell') content.rows[0].cells[0].content = [{ type: 'html', html: '<script>bad</script>' }];
    if (invalid === 'invalid-header') content.headerRows = 10;
    if (invalid === 'oversized-grid') content.columnWidths = Array(10001).fill(150);
    const json = JSON.stringify(raw);
    expect(() => readNoteDocument(json)).toThrow('blocos');
    expect(JSON.stringify(raw)).toBe(json);
  },
);
