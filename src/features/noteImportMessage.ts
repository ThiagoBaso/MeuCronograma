import { userMessage } from './userMessage';

const messages = new Map<string, string>();
function mapMessages(inputs: string[], message: string) {
  for (const input of inputs) messages.set(input, message);
}
mapMessages([
  'O arquivo ZIP está incompleto ou corrompido.',
  'O conteúdo do backup está corrompido.',
  'O arquivo ZIP está danificado ou não é um backup compatível.',
  'O backup está incompleto. Nenhum dado foi restaurado.',
  'O pacote está incompleto.',
], 'O pacote está incompleto ou corrompido. Peça uma nova cópia da anotação e tente novamente.');
mapMessages([
  'O arquivo não está no formato de backup do MeuCronograma.',
  'Este arquivo não é compatível com esta importação do MeuCronograma.',
  'Este arquivo não contém um pacote de anotação válido.',
  'A estrutura das páginas é inválida.',
  'Um anexo do pacote é inválido.',
  'O pacote contém anexos não utilizados.',
  'O backup contém entradas duplicadas ou não suportadas.',
  'O backup contém um endereço de arquivo inválido.',
  'O tamanho de um dos arquivos do backup é inválido.',
  'O backup contém um anexo inesperado.',
], 'Escolha uma cópia editável de anotação exportada pelo MeuCronograma. Backups completos devem ser abertos em Backup e restauração.');
mapMessages([
  'O backup ultrapassa o limite permitido.',
  'O pacote ultrapassa o limite de 512 MB.',
], 'O pacote deve ter até 512 MB. Exporte a anotação em partes e tente novamente.');
mapMessages(['Escolha um backup completo de até 512 MB.'], 'Escolha um pacote válido de anotação com até 512 MB.');
mapMessages([
  'O conteúdo do backup ultrapassa o limite permitido.',
  'O conteúdo das anotações ultrapassa o limite de 32 MB deste formato de backup.',
], 'O texto das anotações ultrapassa o limite de 32 MB do pacote. Exporte menos páginas por vez.');
mapMessages(['Não foi possível conferir o anexo importado.'], 'Não foi possível conferir um anexo da cópia. Tente importar novamente ou peça uma nova cópia.');
mapMessages(['Escolha uma disciplina ativa para receber a anotação.'], 'Escolha uma disciplina ativa para receber a anotação.');

// Only exact, application-authored errors are mapped; arbitrary paths and file names stay hidden.
export function noteImportMessage(error: unknown, fallback: string): string {
  return (error instanceof Error && messages.get(error.message)) || userMessage(error, fallback);
}
