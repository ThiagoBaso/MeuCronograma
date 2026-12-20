# Revisão de estados e mensagens

Registro para correção conjunta, solicitado em 19/12/2026. A revisão foi feita por leitura do código das telas e dos fluxos de dados. As situações abaixo descrevem o comportamento implementado ou riscos identificados no código; ainda precisam ser reproduzidas na interface quando indicado. Prioridades consideram o uso pessoal e os testes com amigos.

## Prioridade alta

Atualização: as descrições abaixo registram a revisão original e não devem ser lidas como descrição do comportamento atual. A classificação atualizada está ao final deste arquivo. A confirmação web foi exercitada em testes automatizados; a autenticação web ainda não está habilitada.

- [x] **Carregamento inicial e erro nas listas principais.** Home, atividades e disciplinas começam com listas vazias e não apresentam estado de carregamento próprio. Antes da consulta terminar, podem mostrar que não há registros. `useTaskRefresh` exibe um alerta em falhas, mas a tela pode continuar com dados antigos ou com a mensagem de lista vazia, sem uma ação de repetição na própria tela. Diferenciar primeira carga, falha e atualização de dados existentes. Referências: `src/app/(tabs)/index.tsx`, `src/app/(tabs)/tasks.tsx`, `src/app/(tabs)/subjects.tsx` e `src/features/useTaskRefresh.ts`.
- [x] **Resultado de uma gravação seguido de falha na atualização.** Ao salvar uma atividade, a gravação acontece antes de fechar o formulário e recarregar a lista. Se o recarregamento falhar, o mesmo bloco de erro informa que não foi possível salvar, embora a atividade possa já ter sido salva. Fluxos de exclusão, conclusão e arquivamento também devem ser examinados para distinguir falha da operação de falha ao atualizar a tela e evitar repetição desnecessária. Referências: `src/app/(tabs)/tasks.tsx` e `src/components/SubjectEditor.tsx`.
- [x] **Gravação parcial de disciplina e horários.** O formulário salva a disciplina e depois grava ou remove horários em operações separadas. Se uma etapa falhar, a mensagem genérica não explica que parte dos dados pode já ter sido gravada. Investigar o tratamento transacional e a repetição segura da operação junto com a mensagem, preservando os dados existentes. Referência: `src/components/SubjectEditor.tsx`.
- [x] **Sincronização e saída da conta.** Em Configurações, o estado e a ação de sincronizar precisam diferenciar trabalho pendente, sem conexão, erro e conclusão. O código informa sucesso antes da última consulta à fila e pode voltar a sincronizar logo depois; revisar a transição para não transmitir conclusão prematura. Se a remoção de cópias locais falhar após sair, o provedor registra um aviso, mas a tela também exibe um alerta genérico de saída bem-sucedida. Mostrar o resultado real e a ação possível. Referências: `src/features/auth/AuthProvider.tsx` e `src/app/(tabs)/config.tsx`.
- [x] **Erros técnicos apresentados diretamente.** Várias telas usam `error.message` de serviços, banco ou arquivos como mensagem ao usuário. Verificar os erros reais e apresentar orientação em português para os casos conhecidos, mantendo um retorno seguro para falhas inesperadas. Não ocultar informações necessárias para resolver o problema nem expor detalhes internos. Exemplos: autenticação, sincronização, atividades, disciplinas, histórico e anexos.
- [x] **Alertas e confirmações no navegador.** Vários fluxos usam `Alert.alert`, incluindo autenticação, atividade e disciplina. O plano já registra a adaptação dessas confirmações como pendência da versão web. Verificar especialmente se falhas, validações e confirmações aparecem e podem ser concluídas no navegador. A prioridade desta verificação deve acompanhar a decisão sobre o suporte à web.

## Prioridade média

- [x] **Home e data selecionada.** O título diz “Atividades para hoje” mesmo ao navegar para outro dia. O estado sem aulas sempre sugere cadastrar disciplinas e horários, inclusive quando existem aulas em outros dias. Adequar as mensagens à data e ao contexto, sem mudar a estrutura visual da Home. Referência: `src/app/(tabs)/index.tsx`.
- [ ] **Estados vazios com próximos passos.** Na lista de disciplinas, atividades, cadernos e notas da disciplina, revisar quando oferecer uma ação direta para criar o primeiro item ou remover um filtro. Evitar sugerir criação quando a lista está vazia por causa de busca, filtro ou seleção de data. Preservar a distinção já existente entre favoritos, histórico e lixeira. Referências: `src/app/(tabs)/subjects.tsx`, `src/app/(tabs)/tasks.tsx`, `src/app/notebooks.tsx` e `src/app/subjects/[id].tsx`.
- [x] **Busca e filtros.** Nas listas de anotações, a mensagem de nenhum resultado não oferece uma ação para limpar busca e filtros em conjunto. Na busca global, a orientação menciona título, trecho e disciplina, embora etiquetas também participem da organização. Revisar a mensagem conforme os filtros realmente ativos e confirmar o comportamento de etiquetas. Referências: `src/app/notebooks.tsx` e `src/app/subjects/[id].tsx`.
- [x] **Lixeira em falha de leitura.** Quando a leitura falha e não há itens já carregados, a tela pode exibir o erro e “Sua lixeira está vazia” ao mesmo tempo. Tratar falha e lista vazia como estados distintos; manter a opção de tentar novamente. Referência: `src/app/note-trash.tsx`.
- [ ] **Histórico e prévia de versões.** A lista oferece nova tentativa ao falhar, mas a prévia selecionada não oferece uma ação equivalente. Quando uma versão não é retornada, revisar se o usuário recebe um estado claro em vez de permanecer no carregamento. Também verificar a mensagem de sucesso ao guardar uma versão, inclusive quando não há mudança para registrar. Referência: `src/components/NoteHistoryModal.tsx`.
- [ ] **Erros no editor de notas.** A falha de salvamento já informa que o texto permanece na tela e oferece nova tentativa; preservar esse comportamento. Revisar mensagens de navegação, favorito, histórico e referência, que compartilham a mesma área e nem sempre indicam claramente qual ação repetir. Verificar acessibilidade dos avisos sem inserir mensagens de salvamento no meio da nota. Referência: `src/app/notes/[id].tsx`.
- [ ] **Anexos.** A imagem informa carregamento e oferece nova tentativa quando falha. Revisar as mensagens para distinguir arquivo ainda não disponível neste aparelho, ausência de rede, falha de visualização e falha ao abrir, quando for possível identificá-las. Conferir a apresentação no Android e no navegador com arquivos reais, preservando o botão de tentativa existente. Referência: `src/components/blocks/AttachmentBlock.tsx` e `src/features/useNoteAttachments.ts`.
- [ ] **Autenticação.** Revisar mensagens para credenciais inválidas, erro de rede, e-mail de confirmação e senha curta. Na recuperação, validar a entrada do e-mail antes do envio, indicar que a solicitação está em andamento e evitar afirmar entrega do e-mail sem confirmação. Os testes de recuperação real permanecem adiados por decisão do usuário. Referência: `src/app/auth.tsx`.
- [ ] **Lembretes.** Quando a permissão é negada ou o agendamento falha, o app informa que a atividade foi salva. Conferir se a pessoa consegue descobrir depois que o aviso não está ativo e como resolver, inclusive ao retornar das configurações do Android. Os testes adicionais após reinício continuam adiados. Referências: `src/app/(tabs)/tasks.tsx` e `src/features/reminders.ts`.
- [ ] **Backup e restauração.** Revisar se os estados de preparação, cancelamento, confirmação de cópia externa e restauração ficam claros em telas pequenas. Manter a distinção entre arquivo preparado e arquivo confirmado fora do app. Verificar se cancelamento e erro sempre explicam o que aconteceu e qual ação pode ser repetida. Referência: `src/app/backups.tsx`.
- [ ] **Formulários e operações em andamento.** Revisar botões desabilitados sem explicação, indicadores sem texto e falhas mostradas somente em alertas. Informar o motivo quando relevante e evitar submissões repetidas, preservando dados digitados em caso de falha. Referências: `src/components/PrimaryButton.tsx`, `src/components/SubjectEditor.tsx`, `src/components/TaskNotes.tsx` e `src/app/auth.tsx`.

## Prioridade de acabamento

- [ ] **Consistência das mensagens.** Padronizar títulos, verbos e ações de recuperação em português, evitando termos de implementação em mensagens para usuários. Revisar singular e plural, inclusive o resumo de atividades.
- [ ] **Acessibilidade dos estados.** Conferir rótulos de carregamento, anúncio de erros importantes, foco após falhas e contraste nos temas claro, escuro e personalizado. Evitar anunciar cada salvamento automático, conforme a preferência já definida para as notas.
- [ ] **Atualização em segundo plano.** Conferir se recarregar dados enquanto a tela está aberta mantém conteúdo anterior de forma compreensível e se falhas repetidas geram alertas excessivos. Testar mudança de dia, retorno ao app e retomada de conexão.

## Verificação da correção futura

- Exercitar cenários de primeira utilização, listas com dados, filtro sem resultado, falha de leitura, falha após gravação e repetição da operação.
- Conferir estados de visitante, conta conectada, sem internet e erro de sincronização, sem apagar dados existentes.
- Verificar temas claro e escuro, tela pequena e leitor de tela. Avaliar o navegador conforme a prioridade definida para web.
- Manter adiados os testes entre dois clientes reais e de recuperação por e-mail até o usuário decidir retomá-los.

## Reavaliação pelo código

- **Corrigido:** a Home distingue hoje de outras datas e não sugere cadastrar disciplinas quando simplesmente não há aulas no dia. A lixeira não apresenta estado vazio junto com erro inicial e oferece nova tentativa.
- **Busca corrigida; estados vazios parcialmente resolvidos:** as listas global e da disciplina oferecem limpeza conjunta de busca e filtros quando não há resultados. A orientação global esclarece que etiquetas usam os filtros, enquanto o texto pesquisa título, trecho e disciplina. Há botões permanentes de criação, mas os demais estados vazios ainda podem receber ações contextuais.
- **Parcial — autenticação:** senha curta, e-mail vazio na recuperação, indicador de operação e mensagem neutra foram tratados; os códigos conhecidos têm mensagens traduzidas. Validar a entrada de e-mail em outros casos e os fluxos reais continua pendente. O teste por e-mail permanece adiado.
- **Prévia do histórico corrigida; demais ações parcialmente resolvidas:** falha ou ausência de uma versão encerra o carregamento e oferece repetição própria, com proteção contra respostas antigas. A preservação do rascunho permanece coberta por testes. Falta revisar o retorno ao guardar uma versão e as mensagens e a acessibilidade das demais ações do editor.
- **Parcial — anexos, lembretes e backup:** existem tentativa de recuperação de anexos, avisos de permissão e distinção entre backup preparado e confirmação externa. Ainda falta conferir a clareza das falhas específicas e os casos de cancelamento e retorno das configurações em uso real.
- **Parcial — formulários, acessibilidade e segundo plano:** há bloqueio de operações em andamento, rótulos em alguns carregamentos e testes de leitura e atualização; isso não cobre todos os controles, foco, contraste ou cenários de retomada.
- Esta reavaliação foi feita por leitura do código e dos testes existentes; não representa nova execução em aparelho, navegador, leitor de tela ou serviço real. Testes entre dois aparelhos, recuperação por e-mail e lembretes após reinício continuam adiados.

## Entrega: busca, filtros e prévia

- [x] Limpar busca e todos os filtros ativos nos estados sem resultados das duas listas de anotações.
- [x] Orientação da busca global compatível com a pesquisa de texto e com os filtros de etiquetas.
- [x] Repetição da leitura de uma prévia e tratamento de versão indisponível, sem carregamento indefinido.
- Verificação: TypeScript e 194 testes automatizados passaram. Incluem limpeza conjunta, repetição da prévia e retorno sem versão. Não houve nova validação manual destes fluxos no aparelho.
- Próximos três ajustes propostos: cancelamento de backup como resultado normal; singular e plural no resumo de atividades; ação de recuperação correspondente ao erro de favorito no editor.

## Entrega: cancelamento, resumo e favorito

- [x] Cancelamento solicitado de backup apresentado como aviso normal, mantendo dados anteriores e a possibilidade de repetir. Falhas inesperadas continuam sendo erros.
- [x] Resumo de atividades distingue singular e plural, inclusive no histórico.
- [x] Falha ao alterar favorito tem ação própria de repetição e preserva o valor solicitado; atualização das páginas não apaga esse erro.
- Verificação: TypeScript e 197 testes passaram. Incluem cancelamento de backup, erro inesperado, singular no resumo e repetição do favorito após falha. Não houve nova validação manual no aparelho.
- Próximos três ajustes propostos: confirmar o resultado ao guardar versão manual; validar formato de e-mail antes de enviar autenticação/recuperação; distinguir gravação de card de andamento de falha posterior ao recarregar a lista.

## Entrega: versões, e-mail e cards

- [x] Versão manual informa se um registro foi criado ou se o conteúdo atual já estava no histórico; o retorno é obtido na transação local.
- [x] Formato de e-mail verificado antes de login, cadastro e recuperação, mantendo a confirmação real a cargo do serviço. O fluxo de nova senha não exige informar e-mail novamente.
- [x] Cards de andamento distinguem falha de gravação de falha posterior na leitura. A repetição atualiza somente a lista, sem inserir outro card. A remoção também distingue esses resultados.
- Verificação: TypeScript e 201 testes passaram, incluindo versão sem alterações, e-mail malformado e recuperação da lista após card gravado. Não houve nova validação manual no aparelho nem recuperação real de senha.
- Próximos três ajustes propostos: preservar rótulo acessível do botão principal durante carregamento; anunciar erros de navegação das notas para leitores de tela; oferecer nova tentativa após falha inicial de leitura dos cards de andamento.
