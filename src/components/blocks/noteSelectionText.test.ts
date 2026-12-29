import { noteSelectionText } from './noteSelectionText';

const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
const document: Document = dom.window.document;
let editor: HTMLDivElement;
let selection: Selection;
beforeEach(() => {
  document.body.innerHTML = '';
  editor = document.createElement('div'); document.body.append(editor);
  selection = dom.window.getSelection(); selection.removeAllRanges();
});
function select(start: Node, from: number, end: Node, to: number) {
  const range = document.createRange(); range.setStart(start, from); range.setEnd(end, to); selection.addRange(range);
}

it('copies only the selected word inside a table cell', () => {
  editor.innerHTML = '<table><tr><td>CELULA ALFA</td><td>BETA</td></tr></table>';
  const node = editor.querySelector('td')!.firstChild!;
  select(node, 7, node, 11);
  expect(noteSelectionText(selection, editor)).toBe('ALFA');
});

it('replaces selected attachments with markers and excludes controls, sizes and errors', () => {
  editor.innerHTML = '<p>Antes</p><div data-copy-text="[Imagem: Aula.png]"><img src="data:image/png;base64,TESTE"><span>Aula.png</span><small>6 KB</small><button>Abrir</button><button>×</button><div role="alert">Falha</div></div>'
    + '<div data-copy-text="[Arquivo: Aula.txt]"><span>Aula.txt</span><small>57 B</small><button>Tentar novamente</button></div><p>Depois</p>';
  selection.selectAllChildren(editor);
  expect(noteSelectionText(selection, editor)).toBe('Antes\n\n[Imagem: Aula.png]\n\n[Arquivo: Aula.txt]\nDepois');
  expect(editor.querySelectorAll('button')).toHaveLength(3);
});

it('preserves table rows and selected text on each side without copying formatting controls', () => {
  editor.innerHTML = '<p>prefixo primeiro</p><table><tr><td>ALFA</td><td>BETA</td></tr><tr><td>GAMA</td><td>DELTA</td></tr></table><div aria-hidden="true">ícone</div><p>último sufixo</p>';
  const paragraphs = editor.querySelectorAll('p');
  select(paragraphs[0].firstChild!, 8, paragraphs[1].firstChild!, 6);
  expect(noteSelectionText(selection, editor)).toBe('primeiro\nALFA\tBETA\nGAMA\tDELTA\núltimo');
});

it('ignores collapsed selections and selections crossing outside the note', () => {
  editor.innerHTML = '<p>Nota</p>';
  selection.collapse(editor.firstChild!, 0);
  expect(noteSelectionText(selection, editor)).toBe('');
  selection.removeAllRanges();
  const outside = document.createElement('p'); outside.textContent = 'Fora'; document.body.append(outside);
  select(editor.querySelector('p')!.firstChild!, 0, outside.firstChild!, 4);
  expect(noteSelectionText(selection, editor)).toBe('');
});
