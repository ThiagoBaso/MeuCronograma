// Only application-authored, actionable messages are shown verbatim. Errors from
// storage, the network and SDKs can contain paths, queries or internal details.
const knownMessages = new Set([
  'Há anexos salvos apenas neste aparelho e sem backup confirmado. Crie e salve um backup completo em Configurações antes de sair da conta.',
  'Conecte-se e sincronize as alterações antes de sair da conta.',
  'A saída da conta já está em andamento.',
  'Há anexos aguardando transferência. Tente sincronizar novamente.',
  'Os dados de exemplo só podem ser carregados quando a lista está vazia.',
  'Esta disciplina não está mais disponível. Atualize a lista e tente novamente.',
  'A disciplina precisa estar arquivada para ser excluída.',
  'Um horário não está mais disponível. Atualize a disciplina e tente novamente.',
  'Esta atividade não está mais disponível. Atualize a lista.',
  'A data da atividade deve ser a data inicial da repetição.',
  'Esta rotina não tem uma programação futura para editar.',
  'A rotina mudou enquanto você editava. Feche e abra a edição novamente.',
  'Informe a data desta ocorrência.',
  'Para preservar o histórico, edite apenas esta ocorrência ou escolha uma ocorrência futura.',
  'A nova repetição deve começar nesta data ou depois dela.',
  'Crie uma nova atividade recorrente para preservar esta conclusão.',
  'A repetição não tem ocorrências no período escolhido. Confira as datas e os dias da semana.',
  'Confira a data inicial e a data final da repetição.',
  'Escolha uma repetição e um tratamento de pendências válidos.',
  'Escolha ao menos um dia da semana.',
  'Informe o nome da atividade.',
  'Informe a data inicial da atividade recorrente.',
  'Informe a data final no formato DD/MM/AAAA ou deixe em branco.',
  'Para usar lembrete, informe uma data e um horário válidos.',
  'Informe uma data válida.',
  'Escolha uma disciplina ativa ou a opção Sem disciplina.',
  'Informe uma data e um horário válido no formato HH:MM.',
  'Escolha uma data e um horário válidos para o lembrete.',
  'Este horário não existe no fuso horário atual. Escolha outro horário.',
  'Escreva uma anotação antes de salvar.',
  'Esta atividade não está disponível para novas anotações.',
  'Esta anotação não está mais disponível. Atualize a lista.',
  'Esta anotação não está disponível nesta conta.',
  'Esta versão não está disponível nesta conta.',
  'A anotação foi alterada. Feche e abra o histórico novamente antes de restaurar.',
  'Uma das anotações não está disponível nesta conta.',
  'Escolha outra anotação.',
  'Este arquivo não está disponível neste aparelho.',
  'A cópia local deste arquivo não foi encontrada.',
  'Esta imagem é muito grande para a prévia. Abra o arquivo para visualizá-la.',
  'Este arquivo não possui prévia de imagem.',
  'Não há um aplicativo disponível para abrir este tipo de arquivo.',
  'Escolha uma imagem JPG, PNG, WebP, GIF ou AVIF.',
  'A imagem deve ter até 10 MB.',
  'O arquivo deve ter até 25 MB.',
  'Use um nome de até 80 caracteres.',
  'Esta etiqueta não está disponível.',
  'Já existe uma etiqueta com esse nome.',
  'A anotação ou etiqueta não está disponível.',
  'O backup está incompleto, corrompido ou usa um formato incompatível.',
  'Este backup já foi restaurado neste perfil.',
  'O backup não contém todos os anexos.',
  'Os anexos ultrapassam o limite de 512 MB por backup.',
  'Este formato permite até 5.000 anexos por backup.',
  'Este formato permite até 100.000 registros por backup.',
  'Há anexos desta anotação que não estão disponíveis neste aparelho. Recupere os arquivos antes de criar um backup completo.',
  'Uma cópia restaurada não passou na conferência. Seus dados anteriores foram preservados.',
  'Informe um nome válido de até 80 caracteres.',
  'Escolha uma base clara ou escura.',
  'Este tema não está mais disponível.',
  'Informe uma cor hexadecimal válida.',
  'Este formato de anotação não é compatível com esta versão do app.',
  'Operação cancelada.',
  'Informe uma cor hexadecimal no formato #RRGGBB.',
  'Opções de cores avançadas inválidas.',
  'Não foi possível salvar a anotação. Tente salvar novamente antes de compartilhar.',
  'As imagens ultrapassam o limite de 50 MB para gerar o PDF.',
  'O pacote ultrapassa o limite de 512 MB.',
  'Uma imagem não está disponível neste aparelho.',
  'Um anexo desta anotação não está disponível neste aparelho.',
]);

const contrastMessages = new Set([
  'Texto e fundo precisam de mais contraste.',
  'Texto e superfícies precisam de mais contraste.',
  'A cor secundária precisa de mais contraste com as superfícies.',
  'A cor secundária precisa de mais contraste com o fundo.',
]);

export function userMessage(error: unknown, fallback: string): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const authErrors: Record<string, string> = {
    invalid_credentials: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
    email_not_confirmed: 'Confirme seu e-mail pelo link recebido antes de entrar.',
    email_address_invalid: 'Confira o endereço de e-mail informado.',
    weak_password: 'A senha não atende aos requisitos. Escolha uma senha mais forte.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    over_email_send_rate_limit: 'Muitos pedidos de e-mail. Aguarde um pouco e tente novamente.',
    user_already_exists: 'Não foi possível criar a conta com esses dados. Tente entrar ou recuperar a senha.',
  };
  if (authErrors[code]) return authErrors[code];
  if (error instanceof Error && knownMessages.has(error.message)) return error.message;
  if (error instanceof Error) {
    const sentences = error.message.match(/[^.]+\./g)?.map((part) => part.trim()) ?? [];
    if (sentences.length && sentences.join(' ') === error.message && sentences.every((part) => contrastMessages.has(part))) return error.message;
    if (/^A cópia local de .+ está incompleta\. Nenhum backup completo foi criado\.$/.test(error.message)) {
      return 'Um anexo está incompleto neste aparelho. Recupere o arquivo antes de criar o backup.';
    }
  }
  if (error instanceof TypeError && /network|fetch/i.test(error.message)) return 'Não foi possível conectar. Confira sua internet e tente novamente.';
  return fallback;
}
