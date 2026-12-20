import { noteImportMessage } from './noteImportMessage';

it.each([
  ['O arquivo ZIP está incompleto ou corrompido.', 'Peça uma nova cópia'],
  ['Este arquivo não é compatível com esta importação do MeuCronograma.', 'Backups completos'],
  ['O backup ultrapassa o limite permitido.', '512 MB'],
  ['O conteúdo do backup ultrapassa o limite permitido.', '32 MB'],
  ['Escolha uma disciplina ativa para receber a anotação.', 'disciplina ativa'],
])('explains known import failures safely: %s', (message, expected) => {
  expect(noteImportMessage(new Error(message), 'Falha inesperada.')).toContain(expected);
});

it('hides internal errors and arbitrary file names', () => {
  expect(noteImportMessage(new Error('SQLITE: /private/path query failed'), 'Falha inesperada.')).toBe('Falha inesperada.');
  expect(noteImportMessage(new Error('O arquivo /private/nome está incompleto ou corrompido.'), 'Falha inesperada.')).toBe('Falha inesperada.');
});
