import { userMessage } from './userMessage';

it('translates known authentication errors and hides unexpected technical details', () => {
  expect(userMessage({ code: 'invalid_credentials' }, 'Tente novamente.')).toContain('E-mail ou senha');
  expect(userMessage(new TypeError('Network request failed'), 'Tente novamente.')).toContain('internet');
  expect(userMessage(new Error('SQLITE_ERROR: SELECT secret FROM /private/path'), 'Tente novamente.')).toBe('Tente novamente.');
  expect(userMessage(new Error('Escolha ao menos um dia da semana.'), 'Tente novamente.')).toBe('Escolha ao menos um dia da semana.');
});
