# Revisão de estados e mensagens

**Rascunhos — implementação em 29/12:** journal local solicitado a cada alteração, com remoção condicional na transação do salvamento e recuperação em cópia separada ao abrir o editor da disciplina. Falha de gravação da cópia usa o aviso de erro existente; layout preservado. Isolamento entre contas, consumo único, preservação de snapshot mais recente, links para anexos originais e recuperação do editor cobertos por testes. TypeScript e 436 testes passaram. APK instalado: recuperação de nota nova e existente conferida após encerramento 100 ms depois de digitar; encerramento sem espera ainda pode perder caracteres em trânsito. TalkBack após falhas e demais ensaios reais continuam discriminados em `VALIDACAO_INTEGRADA.md`.

**Retomada em 29/12:** criação direta pelo caderno funcionou e a nota de teste persistiu após autosave/reabertura; a intermitência anterior não foi reproduzida nem considerada corrigida. TalkBack real e ações focáveis do menu conferidos, com configurações originais restauradas. Ordem de gestos, áudio e foco após falhas continuam sem encerramento nesta rodada. TypeScript e 87 testes passaram. Nenhuma mudança no código do produto. Proteção contra perda do último trecho no encerramento imediato continua pendente. Detalhes em `VALIDACAO_INTEGRADA.md`.

## Validação integrada de 22 a 24/12

**Complemento da sétima rodada, em 24/12:** corrigida e conferida no Motorola a cópia de seleção que incluía controles dos anexos. Cópia integral com marcadores e palavra selecionada na tabela também foram conferidas. Fonte 1.5 revisada em listas, cadastros, Configurações, Aparência e login; corrigida a largura de Cancelar no header da disciplina. Importação interrompida e nova tentativa de 81 páginas conferidas, sem páginas parciais visíveis e com conjunto completo na nova exportação. Segundo plano preservou a edição, mas **matar o processo imediatamente após digitar perdeu o último trecho ainda não salvo**; proteção/recuperação de rascunho continua aberta. Investigar também o atalho Nova anotação do caderno que não abriu nas tentativas por ADB. TypeScript e 431 testes em 42 suítes passaram; APK final instalado. Evidências, limites e próximos três pontos em `VALIDACAO_INTEGRADA.md`.

**Complemento da sexta rodada, concluída em 24/12:** fonte 1.5 conferida na Home e no editor de atividade; corrigida e instalada a barra inferior para respeitar fonte ampliada e área segura. Cancelar seletores não criou nota vazia; selecionar uma origem que recusa leitura preservou o texto e permitiu nova tentativa com imagem válida. PDF de seis páginas com tabela de 12 colunas e 25 linhas de dados foi renderizado e inspecionado, incluindo a continuidade da tabela e todos os marcadores. TypeScript e 427 testes em 41 suítes passaram. Fonte/resolução restauradas e auxiliar de teste removido. A falha ensaiada é de leitura da origem selecionada; falta de espaço, perda posterior de acesso e outras telas com fonte ampliada continuam pendentes. Alcance e próximos três pontos em `VALIDACAO_INTEGRADA.md`.

**Complemento da quinta rodada:** após reconectar o Motorola por Wi-Fi, foram exercitados repetição semanal, mensal no dia 31, prévia além de 30 dias e edição de data distante. Arquivamento/restauração no mesmo dia de uma disciplina com horários e rotina vinculados preservou a pendência atual e suspendeu/retomou os itens futuros. As quatro suítes relacionadas passaram em 153 testes. Sem nova alteração de código ou falha funcional reproduzida na amostra; limites e próximos três ensaios constam em `VALIDACAO_INTEGRADA.md`.

**Complemento da quarta rodada, via Wi-Fi:** conferidos cópia de seleção no título e em múltiplos parágrafos; validação de formato de data, término de rotina diária, exceção de título preservada após edição global e histórico de cancelamento com andamento. A amostra do editor em 356 dp foi inspecionada em claro, escuro e tema personalizado, com medição adicional de oito combinações de texto nas paletas padrão. Sem alteração de código ou nova falha funcional reproduzida nesta rodada. Os limites e próximos testes estão em `VALIDACAO_INTEGRADA.md`.

**Complemento da terceira rodada:** gestão de uma etiqueta de teste e arquivamento/restauração da disciplina de validação exercitados no Motorola. TalkBack básico conferido com ativação real e foco visível; leitura em voz alta confirmada como compreensível pelo usuário. A ordem de foco por gestos e os anúncios em cenários de falha continuam exigindo conferência. Valores originais dos serviços de acessibilidade restabelecidos. Evidências, limites e pendências atuais constam em `VALIDACAO_INTEGRADA.md`.

**Complemento da segunda rodada:** PDF real renderizado e inspecionado em duas páginas; ZIP de nota com subpágina e imagem recebido localmente e importado no próprio Motorola; versão manual restaurada e estado anterior preservado no histórico após reabrir o processo. Os detalhes estão em `VALIDACAO_INTEGRADA.md`. Esses três ensaios foram concluídos na amostra de teste; TalkBack, etiquetas, arquivamento/restauração de disciplinas e ensaios entre clientes continuam pendentes. Nenhum código do produto foi alterado nesta rodada.

Consultar `VALIDACAO_INTEGRADA.md` para a evidência atual no Motorola e as pendências restantes. A geração e a instalação do APK atualizado foram concluídas, assim como a conferência de vários fluxos offline e a restauração de um backup com somente registros manuais de teste. Foi corrigida uma falha real: o validador de backup rejeitava rotinas sem data final. A versão corrigida passou em TypeScript e 427 testes e foi instalada. Isso substitui as antigas pendências de apenas gerar/instalar APK; não encerra automaticamente validação com TalkBack, casos de falha, recebimento entre clientes ou os testes adiados.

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
- [x] **Histórico e prévia de versões.** A lista oferece nova tentativa ao falhar, mas a prévia selecionada não oferece uma ação equivalente. Quando uma versão não é retornada, revisar se o usuário recebe um estado claro em vez de permanecer no carregamento. Também verificar a mensagem de sucesso ao guardar uma versão, inclusive quando não há mudança para registrar. Referência: `src/components/NoteHistoryModal.tsx`.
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
- **Busca corrigida; estados vazios parcialmente resolvidos:** as listas global e da disciplina oferecem limpeza conjunta de busca e filtros quando não há resultados. A orientação global esclarece que etiquetas usam os filtros, enquanto o texto pesquisa título, trecho e disciplina. A lista sem disciplinas ativas oferece criação contextual; outros estados vazios ainda precisam de revisão.
- **Parcial — autenticação:** senha curta, e-mail vazio na recuperação, indicador de operação e mensagem neutra foram tratados; os códigos conhecidos têm mensagens traduzidas. Validar a entrada de e-mail em outros casos e os fluxos reais continua pendente. O teste por e-mail permanece adiado.
- **Histórico corrigido; demais ações do editor parcialmente resolvidas:** a lista não mostra histórico vazio quando a leitura falha; a prévia oferece repetição própria e trata versão indisponível. Guardar versão distingue registro novo de conteúdo já guardado. Falha na referência inversa mantém o destino para repetir a inserção. Outras mensagens e a acessibilidade do editor ainda precisam de revisão.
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

## Entrega: acessibilidade e leitura dos cards

- [x] Botão principal preserva seu nome acessível durante o carregamento, informa estado ocupado e continua bloqueando submissões repetidas.
- [x] Erros de navegação das notas usam marcação de alerta e região de anúncio assertiva. A confirmação real com leitor de tela permanece pendente.
- [x] Falha inicial de leitura dos cards oferece nova tentativa, inclusive em modo somente leitura. Estado vazio não aparece junto de falha de leitura ou atualização.
- Verificação: TypeScript e 204 testes passaram. Os testes verificam atributos de acessibilidade e recuperação dos dados, sem substituir execução com TalkBack/VoiceOver.
- O celular não foi detectado pelo ADB nesta entrega; instalação e teste no aparelho não foram executados.
- Próximos três ajustes propostos: não exibir histórico vazio quando sua leitura falhar; ação direta para criar a primeira disciplina no estado vazio; ação de repetição adequada quando falhar a inserção de uma referência entre notas.

## Entrega: histórico, primeira disciplina e referências

- [x] Falha inicial de leitura do histórico mostra erro e nova tentativa, sem mensagem de histórico vazio; uma leitura posterior vazia mostra o estado correto.
- [x] Lista sem disciplinas ativas oferece a criação da primeira disciplina no próprio estado vazio. A lista de arquivadas não sugere criação; o atalho flutuante permanece nas listas ativas com itens.
- [x] Falha ao inserir uma referência em outra nota oferece repetição da inserção no mesmo destino. O erro fica separado da atualização de páginas, e uma falha de leitura após a inserção não pede outra gravação.
- Verificação: TypeScript e 207 testes automatizados passaram. Incluem erro e recuperação do histórico, criação contextual e repetição da referência. ADB não detectou o celular; não houve instalação ou teste em aparelho nesta entrega.
- Próximos três ajustes propostos: ação contextual para criar a primeira atividade sem confundir data filtrada; repetição própria quando falhar a abertura do histórico no editor; orientação específica quando falhar a abertura de outra página, sem oferecer apenas atualização da lista.

## Entrega: atividade vazia e abertura de páginas

- [x] Lista sem atividades pendentes oferece ação direta para criar uma atividade no formulário existente. Essa lista não filtra por data; o histórico vazio não oferece criação.
- [x] Falha ao abrir o histórico no editor mantém o conteúdo e oferece repetir a abertura, sem depender da atualização da lista de páginas.
- [x] Falha ao abrir outra página preserva o editor e o destino para nova tentativa. Página ausente recebe orientação para escolher outra anotação no caderno e não gera navegação inválida.
- Verificação: TypeScript e 43 testes das suítes `SubjectNotebook` e `TaskEditor` passaram, incluindo quatro cenários novos. ADB não detectou aparelho; instalação e teste no celular não foram realizados nesta entrega.
- Próximos três ajustes propostos: corrigir a orientação de favoritos vazios, que ainda menciona estrela no topo apesar do menu atual; oferecer acesso às disciplinas no estado sem cadernos; distinguir alteração de etiqueta já gravada de falha posterior ao atualizar a lista, evitando repetir gravações.

## Entrega: favoritos, cadernos e etiquetas

- [x] Favoritos vazios orientam a usar “Adicionar aos favoritos” no menu de três pontos da nota.
- [x] Cadernos sem anotações oferecem acesso direto às disciplinas. Busca e filtros sem resultados continuam com a ação de limpeza, sem sugerir que o caderno está vazio.
- [x] Criar, renomear, vincular e excluir etiquetas distinguem falha de gravação de falha posterior de leitura. Após gravar, a sincronização é solicitada e a nova tentativa apenas atualiza a lista. Alterações ficam bloqueadas enquanto a lista estiver desatualizada; falha de gravação preserva o nome digitado.
- Verificação: TypeScript e 38 testes nas suítes `NoteLabels` e `SubjectNotebook` passaram. Incluem as quatro operações de etiqueta seguidas de falha na leitura, preservação de entrada em falha de gravação e navegação contextual. ADB não detectou celular; instalação e testes no aparelho não foram realizados.
- Próximos três ajustes propostos, dentro de formulários, consistência e acessibilidade: indicar operação em andamento ao abrir/atualizar etiquetas; orientar a criação quando não houver etiquetas; anunciar progresso e conclusão de backup de forma adequada, reservando alerta para falhas.

## Entrega: carregamento de etiquetas e anúncios do backup

- [x] Gerenciador de etiquetas mostra indicador ao abrir, mantém seu nome acessível e informa estado ocupado. No painel, salvar e atualizar exibem a operação em andamento e bloqueiam alterações concorrentes.
- [x] Lista de etiquetas vazia após leitura bem-sucedida orienta a digitar um nome e tocar em Criar. A orientação não aparece durante carregamento ou falha.
- [x] Progresso, preparo, confirmação externa e resultados normais de backup usam regiões de anúncio educadas (`polite`); falhas usam alerta assertivo. O indicador visual não gera anúncio duplicado. A preparação continua distinta da confirmação de cópia externa.
- Verificação: TypeScript e 9 testes das suítes `NoteLabels` e `BackupsScreen` passaram, incluindo abertura e atualização com leitura pendente e atributos dos anúncios. Não houve validação com leitor de tela real. ADB não detectou celular; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código, dentro de segundo plano, erros e acessibilidade: proteger a busca global contra respostas antigas ao trocar etiquetas; manter resultados anteriores visíveis quando sua atualização falhar; melhorar os estados acessíveis de carregamento e nova tentativa dos anexos, incluindo identificação do arquivo.

## Entrega: atualização da busca global e anexos

- [x] Busca global consulta notas, etiquetas e vínculos em conjunto e publica apenas o resultado completo da consulta atual. Respostas antigas não substituem o filtro mais recente; dados de outro proprietário não são apresentados enquanto uma nova conta carrega.
- [x] Atualização com falha mantém os últimos resultados completos e oferece nova tentativa. Se o filtro mudou, a tela identifica os resultados anteriores até a nova consulta concluir. Erro inicial não apresenta caderno vazio.
- [x] Imagens anunciam carregamento com o nome do arquivo; a tentativa de recuperação identifica o anexo e o botão de abertura informa estado ocupado sem perder seu nome acessível.
- Verificação: TypeScript e 40 testes em `SubjectNotebook`, `AttachmentBlock` e `useTaskRefresh` passaram. Incluem consultas fora de ordem, leitura parcial com falha, recuperação e estados DOM dos anexos. O DOM foi exercitado em ambiente simulado, sem teste em navegador real ou leitor de tela. ADB não detectou celular; não houve instalação ou teste em aparelho.
- Próximos três ajustes identificados no código: aplicar proteção de respostas antigas e preservação de conteúdo também ao caderno de uma disciplina; oferecer repetição da restauração da nota na lixeira quando essa operação falhar; proteger leituras da lixeira contra respostas antigas, inclusive após restauração ou troca de conta.

## Entrega: caderno da disciplina e restauração da lixeira

- [x] Caderno da disciplina publica disciplina, notas e etiquetas somente após leitura completa e atual. Troca de disciplina ou proprietário inicia uma instância sem os dados anteriores; falha de atualização mantém o conteúdo já carregado com aviso e nova tentativa.
- [x] Falha de restauração na lixeira tem mensagem e botão próprios para repetir a restauração da mesma nota. Atualizar a lista não apaga esse erro nem substitui a tentativa de restaurar por uma leitura.
- [x] Leituras da lixeira são invalidadas quando ficam antigas ou quando uma restauração começa. Não podem recolocar uma nota já restaurada. Troca de conta descarta o estado anterior e impede que a conclusão de uma restauração antiga altere a tela ou navegue na nova conta.
- Verificação: TypeScript e 44 testes em `SubjectNotebook` e `useTaskRefresh` passaram. Incluem troca de disciplina com resposta atrasada, preservação após leitura parcial com falha, repetição da restauração, leitura atrasada após restauração e leitura/operação pendente durante troca de conta. ADB não detectou aparelho; instalação e teste no celular não foram realizados.
- Próximos três ajustes identificados no código: repetir a criação de uma versão manual quando essa gravação falhar, em vez de apenas recarregar o histórico; oferecer recuperação específica para falha ao mover uma nota para a lixeira; preservar as etiquetas exibidas no editor e oferecer nova tentativa quando sua leitura falhar, em vez de fazê-las desaparecer.

## Entrega: versão manual, envio à lixeira e etiquetas do editor

- [x] Falha na criação de versão manual tem tentativa própria que repete a gravação. Se a versão já foi salva e apenas a leitura seguinte falhar, a tentativa atualiza somente a lista e mantém a confirmação da gravação.
- [x] Falha ao mover uma nota para a lixeira mantém o editor e oferece repetir a operação já confirmada. A repetição termina o salvamento do rascunho atual antes de mover a nota; atualizar as páginas não apaga esse erro.
- [x] Etiquetas exibidas no editor permanecem após falha de leitura, com aviso e ação própria para atualizar. Leituras antigas não substituem uma atualização mais recente.
- Verificação: TypeScript e 46 testes de `SubjectNotebook` passaram, incluindo repetição das duas gravações, leitura após versão salva, preservação de etiquetas e respostas fora de ordem. ADB não detectou celular; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código: proteger a atualização de páginas/referências do editor contra respostas antigas; proteger a lista de versões do histórico contra leituras concorrentes e respostas após fechamento; impedir que editar ou cancelar o nome de uma etiqueta durante uma gravação faça perder texto digitado.

## Entrega: concorrência no editor, histórico e etiquetas

- [x] Atualizações de páginas, destinos e referências do editor usam identificação da consulta atual e descartam respostas/erros anteriores, inclusive após desmontagem. Uma leitura iniciada antes de alterar um favorito não sobrescreve essa alteração.
- [x] Lista do histórico descarta consultas anteriores e respostas após fechamento; mudança de nota ou proprietário reinicia o estado. Erros de leitura da lista ficam separados dos erros da prévia/restauração.
- [x] Nome da etiqueta e cancelamento da edição ficam bloqueados durante a operação. Falha de gravação devolve o campo com o nome preservado; sucesso limpa apenas o nome enviado.
- Verificação: TypeScript e 59 testes em `SubjectNotebook` e `NoteLabels` passaram. Incluem respostas fora de ordem, erro de navegação antigo, fechamento/reabertura do histórico e edição/cancelamento durante renomeação com sucesso ou falha. ADB não detectou celular; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código, dentro de segundo plano, consistência e acessibilidade: impedir navegação tardia ao concluir abertura de página/histórico após sair da nota ou trocar de conta; corrigir singular/plural na prévia de importação de anotações (`página(s)` e `anexo(s)`); preservar o nome acessível do botão “Importar cópia” durante a importação e informar seu estado ocupado.

## Entrega: navegação pendente e prévia de importação

- [x] Abertura de página e histórico captura a sessão de foco do editor e ignora conclusões após perda de foco, troca de nota ou conta. Criar subpágina e voltar ao caderno após salvar também verificam se a navegação continua válida.
- [x] Prévia de importação usa página/páginas e anexo/anexos conforme a quantidade, incluindo zero anexos.
- [x] Botão “Importar cópia” mantém o nome acessível, informa estado ocupado/desabilitado durante a importação e não repete a submissão; o indicador visual não recebe anúncio próprio.
- Verificação: TypeScript e 59 testes de `SubjectNotebook` passaram, incluindo seis combinações de abertura pendente e saída, singular/plural e importação demorada sem duplicação. ADB não detectou celular; não houve instalação ou teste em aparelho ou leitor de tela real.
- Próximos três ajustes identificados no código: impedir navegação tardia também ao concluir o envio de uma nota para a lixeira; informar o estado ocupado e nomes acessíveis das ações de compartilhamento; apresentar motivos seguros para falhas conhecidas na importação de pacotes, mantendo mensagem genérica para erros internos inesperados.

## Entrega: conclusão da exclusão recuperável, compartilhamento e erros de importação

- [x] Envio de nota à lixeira verifica a sessão após salvar e após gravar a exclusão recuperável. Sair da nota ou trocar de conta impede navegação tardia; se a gravação já começou, sua conclusão local é preservada.
- [x] Ações de PDF e cópia editável têm nomes acessíveis explícitos, descrições como dicas e estado ocupado somente na ação escolhida. Ambas ficam bloqueadas durante preparo, que é anunciado de forma educada; falhas usam alerta assertivo.
- [x] Importação traduz falhas conhecidas de formato, integridade, limite e destino para orientações sobre pacotes de anotação. O mapeamento usa mensagens exatas do aplicativo; caminhos, nomes arbitrários e erros técnicos inesperados ficam ocultos pela mensagem genérica. Falha de importação mantém a prévia e permite nova tentativa.
- Verificação: TypeScript e 73 testes em `SubjectNotebook`, `NoteSharePopup` e `noteImportMessage` passaram. ADB não detectou celular; instalação, teste em aparelho e leitor de tela real não foram realizados.
- Próximos três ajustes identificados no código: distinguir cópia já importada de falha posterior ao abrir a nota; tratar falha ao limpar arquivos temporários ao fechar a prévia de importação; distinguir restauração de backup concluída de falha posterior na limpeza dos arquivos temporários.

## Entrega: resultado das operações e limpeza temporária

- [x] Importação concluída seguida de falha na abertura informa que a cópia já existe e oferece abrir a mesma nota novamente, sem repetir a importação.
- [x] Fechar prévia ou concluir importação trata falhas de limpeza como aviso próprio, sem rejeição sem tratamento. A tentativa de limpeza não importa outra cópia e só manipula os temporários do pacote.
- [x] Restauração concluída remove a ação de restaurar aquela prévia, solicita sincronização e preserva a confirmação mesmo quando a limpeza falha. A tentativa adicional limpa temporários, sem restaurar os dados novamente.
- [x] Correção necessária no armazenamento Android: um temporário só deixa de ser rastreado após sua exclusão funcionar. Assim, a tentativa posterior executa a exclusão de verdade; arquivos não rastreados permanecem intocados.
- Verificação: TypeScript e 72 testes em `SubjectNotebook`, `BackupsScreen` e `backupFiles` passaram. Incluem importação com falha posterior de navegação, fechamento com falha de limpeza, backup já restaurado, repetição sem gravação duplicada e exclusão temporária com falha/recuperação. ADB não detectou celular; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código: isolar progresso e resultados de operações de backup após troca de conta; preservar um backup novo quando a limpeza do arquivo anterior falhar durante sua substituição; atualizar a orientação dos dados de exemplo em Configurações para os nomes atuais das telas (Home e Disciplinas).

## Entrega: sessão de backup, substituição e orientação dos exemplos

- [x] Estado de backup é separado por conta/prontidão. Progresso, erro, confirmação e conclusão de uma operação anterior não alteram a sessão atual nem liberam seus botões. Arquivos usados por uma operação pendente são liberados após ela terminar, evitando limpeza durante a leitura/gravação.
- [x] Criar ou escolher outro backup publica o novo arquivo antes de limpar o anterior. Falha nessa limpeza preserva o novo backup e oferece tentativa exclusiva de limpeza; não solicita recriar ou selecionar o arquivo novamente.
- [x] Orientação após carga explícita de exemplos usa os nomes atuais Home, Atividades e Disciplinas. A carga continua restrita ao desenvolvimento e depende da ação do usuário.
- Verificação: TypeScript e 10 testes em `BackupsScreen` e `backupFiles` passaram, incluindo progresso/resultado antigos após trocar de conta, bloqueio da operação atual, liberação após salvar e substituição com falha na limpeza anterior. ADB não detectou celular; sem instalação ou teste no aparelho.
- Próximos três ajustes identificados no código: corrigir o resumo de atividades que ainda diz “Carregando atividades” após falha inicial; indicar leitura em andamento no histórico de uma rotina e ignorar respostas após fechar/trocar a atividade; impedir alterações nos campos da disciplina durante salvamento para não perder alterações digitadas depois do envio.

## Entrega: resumo das atividades, histórico da rotina e campos da disciplina

- [x] Resumo das atividades distingue falha inicial de carregamento em andamento; mantém a nova tentativa existente e não apresenta lista vazia como resultado de erro.
- [x] Histórico da rotina informa leitura em andamento, bloqueia pedidos repetidos e oferece nova leitura no próprio formulário após falha. Fechar/trocar a atividade invalida a resposta anterior; troca de conta/prontidão inicia uma sessão sem os dados do formulário anterior.
- [x] Salvamento/arquivamento da disciplina bloqueia edição de texto, tipo, cor e horários e impede submissões concorrentes. Falha de gravação libera os controles com os valores enviados preservados. O seletor compartilhado de cores aceita estado desabilitado.
- Verificação: TypeScript e 83 testes em `TaskEditor`, `SubjectEditor` e `SubjectNotebook` passaram, incluindo carregamento inicial com falha e repetição, histórico atrasado após troca de atividade, bloqueio de campos e gravação com sucesso/falha. O teste de atividades utiliza o hook real de atualização. ADB não detectou celular; não houve instalação ou teste no aparelho.
- Próximos três ajustes identificados no código: bloquear também os campos do formulário de atividade durante salvamento; distinguir falha ao solicitar permissão de notificações de permissão negada, mantendo claro que a atividade foi salva; isolar o formulário de disciplinas ao trocar de conta e impedir retornos tardios de gravação/arquivamento na nova sessão.

## Entrega: bloqueio da atividade, permissão e sessão de disciplinas

- [x] Formulário de atividade bloqueia título, descrição, disciplina, datas, horários, recorrência, lembrete e cor durante gravação. Seletores compartilhados aceitam estado desabilitado e popups de configuração não ficam interativos durante a operação. Falha de gravação preserva os valores enviados e libera os campos.
- [x] Erro ao solicitar/conferir notificações tem aviso próprio e não é apresentado como permissão negada. Ambos os avisos confirmam que a atividade já foi salva; o agendamento não é tentado sem permissão confirmada.
- [x] Lista e formulário de disciplinas separam estado por conta/prontidão. Troca de conta fecha o formulário anterior; conclusões, erros e confirmações pendentes de salvamento/arquivamento não fecham a nova tela nem exibem avisos da sessão anterior.
- Verificação: TypeScript e 93 testes em `TaskEditor`, `SubjectEditor` e `SubjectNotebook` passaram. Incluem campos e recorrência bloqueados, falha com rascunho preservado, permissão negada versus API com erro, troca de conta e operações antigas com sucesso/falha. ADB não detectou celular; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código: proteger a conclusão do salvamento de atividades e os avisos de lembretes contra troca de conta/saída da tela; bloquear conclusões repetidas da mesma atividade enquanto a gravação estiver pendente; adequar a confirmação de exclusão de atividade ao modo visitante e ao envio posterior quando houver conta e o app estiver offline.

## Entrega: retornos da atividade, conclusão pendente e exclusão contextual

- [x] Salvamento verifica a sessão de foco antes de pedir permissão, mostrar avisos de lembrete, fechar o formulário ou atualizar a lista. Perda de foco, desmontagem ou troca de conta invalida retornos antigos, preservando a gravação local já iniciada. A ação de abrir configurações de um aviso antigo também verifica a sessão.
- [x] Concluir/reabrir mantém bloqueio por atividade enquanto grava e atualiza a lista. Toques repetidos não enviam outra operação; conclusão ou falha libera o controle. Falha permite tentar novamente.
- [x] Confirmação de exclusão informa remoção local no modo visitante; em conta offline, informa envio quando houver conexão; nos demais estados, informa envio na próxima sincronização, sem prometer conclusão remota imediata.
- Verificação: TypeScript e 32 testes de `TaskEditor` passaram. Incluem gravação e permissão pendentes após perda de foco/troca de conta, conclusão duplicada com sucesso/falha e mensagens de exclusão nos três contextos. ADB não detectou celular; não houve instalação ou teste no aparelho.
- Próximos três ajustes identificados no código: proteger exclusão/cancelamento e encerramento de recorrência contra confirmações ou conclusões tardias de outra sessão; impedir edição/salvamento da mesma atividade enquanto sua conclusão estiver pendente; invalidar a leitura do histórico da rotina quando a tela perder o foco.

## Entrega: ações de atividade e perda de foco

- [x] Exclusão, cancelamento de ocorrência e encerramento de repetição usam a mesma proteção de sessão e formulário. Confirmações antigas não iniciam gravações após saída/troca; operações já iniciadas não fecham novos formulários nem exibem erros de outra sessão. Submissões repetidas durante essas operações ficam bloqueadas.
- [x] Conclusão pendente bloqueia a abertura da mesma atividade e seu salvamento. O bloqueio permanece até a gravação e a atualização terminarem, prevenindo que uma edição sobrescreva o estado anterior de conclusão.
- [x] Perda de foco invalida a leitura do histórico da rotina e libera seu estado de carregamento. Resultado ou erro da leitura anterior não abre o histórico nem mostra aviso fora da sessão.
- Verificação: TypeScript e 44 testes de `TaskEditor` passaram, incluindo as três operações com confirmações/conclusões antigas, reabertura do formulário, edição bloqueada durante conclusão e histórico com sucesso/falha após perder foco. ADB não detectou celular; sem instalação ou teste no aparelho.
- Próximos três ajustes identificados no código, dentro de formulários, consistência e segundo plano: proteger também a confirmação de descartar anotação de andamento contra troca de formulário/perda de foco; informar visualmente no card quando a conclusão está sendo gravada, explicando seu bloqueio; aplicar a formatação automática de horário já usada nas atividades também aos horários da disciplina.

## Entrega: descarte de rascunho, andamento da conclusão e horários

- [x] Confirmação de descarte verifica sessão de foco e formulário. Confirmações antigas não fecham outro formulário nem descartam o texto após perda de foco/troca de conta; o descarte atual continua funcionando.
- [x] Card mostra “Atualizando atividade…” enquanto concluir/reabrir grava e atualiza os dados, explicando o bloqueio temporário de edição. O aviso é removido após sucesso ou falha e usa anúncio educado.
- [x] Início e fim dos horários da disciplina usam o formatador compartilhado, teclado numérico e limite de cinco caracteres. Digitar `1930` produz `19:30`; correção e exclusão permanecem possíveis. A validação de hora e intervalo continua no salvamento.
- Verificação: TypeScript e 55 testes em `TaskEditor` e `SubjectEditor` passaram, incluindo descarte atual versus confirmação antiga, aviso durante conclusão e horários formatados enviados ao repositório. APK Android compilado com sucesso em `dist/android/MeuCronograma-1.0.0-arm64.apk`. O ADB detectou aparelho aguardando autorização USB; instalação e teste no aparelho não foram realizados.
- Próximos três ajustes identificados no código da aparência, dentro de formulários e recuperação de erros: bloquear campos e controles do tema durante salvamento; impedir submissões concorrentes ao salvar/aplicar/excluir temas; oferecer nova tentativa para carregar as cores salvas quando essa leitura falhar.

## Entrega: edição de temas e recuperação das cores salvas

- [x] Nome, cores básicas/avançadas, base, grupos e restauração de cores ficam bloqueados enquanto o tema salva. Popups de cores não ficam interativos durante a operação; falha preserva o rascunho enviado e libera os controles.
- [x] Operações de salvar, aplicar e excluir temas usam bloqueio imediato por referência, além dos controles desabilitados. Uma nova operação pode ser iniciada após a anterior terminar ou falhar.
- [x] Falha de leitura das cores salvas tem aviso independente e tentativa própria, com estado ocupado. Recuperar as cores atualiza somente as opções, sem salvar tema ou redefinir o rascunho.
- Verificação: TypeScript e 5 testes de `AppearanceScreen` passaram, incluindo gravação com sucesso/falha, bloqueio dos controles avançados, operações repetidas e recuperação de cores com rascunho preservado. ADB não detectou celular; não houve compilação de novo APK, instalação ou teste em aparelho nesta entrega.
- Próximos três ajustes identificados no código: informar falhas na leitura dos temas/preferência de aparência e oferecer recuperação sem assumir silenciosamente o modo Sistema; impedir que uma leitura antiga substitua uma cor personalizada recém-adicionada; oferecer tentativa própria para guardar uma cor personalizada quando essa gravação falhar, preservando a cor aplicada no rascunho.

## Entrega: falhas da aparência e gravação de cores

- [x] Provedor distingue inicialização concluída de preferência lida com sucesso. Falha inicial libera a abertura do app com visual temporário, sem gravar ou marcar Sistema como preferência conhecida. Configurações informa que a aparência precisa de atenção; a tela de aparência oferece nova leitura. Falha de atualização mantém o último tema completo.
- [x] Guardar uma cor invalida leituras anteriores das opções. Resposta antiga não substitui a lista com a cor recém-adicionada; preferências de contas diferentes continuam separadas.
- [x] Cor personalizada aplicada ao rascunho, mas não guardada nas opções, tem aviso e tentativa próprios. A tentativa repete apenas a gravação daquela cor, sem reaplicar cores, limpar o nome ou salvar o tema. Pedidos repetidos para a mesma cor ficam bloqueados durante a gravação.
- Verificação: TypeScript e 12 testes em `AppearanceScreen`, `AppearanceProvider` e `StartupScreen` passaram. Incluem recuperação sem gravar preferência, último tema preservado, resposta antiga de cores, cor com falha/recuperação e regressão da inicialização. ADB não detectou celular; sem novo APK, instalação ou teste no aparelho nesta entrega.
- Próximos três ajustes identificados no código de anexos, dentro dos pontos ainda parciais da revisão: evitar sincronização quando a falha ocorrer apenas na geração da prévia ou na abertura externa do arquivo; preservar orientações conhecidas, como imagem grande para prévia, sem encobri-las com erro de outra tentativa; tornar explícita a ação de tentar abrir novamente um anexo após falha.

## Entrega: recuperação seletiva e nova tentativa de abertura de anexos

- [x] Recuperação automática ocorre somente quando faltam metadados ou a cópia local. Erros de prévia, acesso ao armazenamento e aplicativo externo não provocam sincronização. A consulta por proprietário é mantida em cada tentativa; recuperação automática ocorre no máximo uma vez por pedido.
- [x] Mensagens conhecidas explicam imagem grande para prévia, cópia local ausente, formato sem prévia e ausência de aplicativo para abrir. Falha da sincronização não substitui a orientação original de arquivo ausente por detalhes internos. Imagem acima do limite de prévia ainda pode ser aberta como arquivo.
- [x] O mesmo botão de abertura/transferência mostra “Tentar novamente” após falha, com nome acessível identificando arquivo e ação. Durante a tentativa informa andamento, mantém o nome acessível e bloqueia cliques repetidos. Sucesso remove o erro sem recarregar a prévia ou alterar a estrutura visual.
- Verificação: TypeScript e 17 testes em `NoteAttachments`, `AttachmentBlock` e `userMessage` passaram. Incluem ausência de sincronização em falhas locais, recuperação única de metadados/bytes, preservação de orientação após falha de recuperação e tentativa explícita de abrir/baixar. DOM exercitado em ambiente simulado; sem navegador real, leitor de tela ou arquivos reais nesta entrega. ADB não detectou celular; sem novo APK, instalação ou teste no aparelho. A categoria Anexos permanece parcial pela validação real pendente.
- Próximos três ajustes identificados em `TaskNotes`, dentro de formulários e atualização em segundo plano: isolar rascunhos e retornos de gravação/exclusão ao trocar atividade ou conta; bloquear imediatamente gravações e confirmações de exclusão repetidas; impedir que uma leitura em segundo plano anterior à gravação recoloque cards desatualizados após salvar/remover.

## Entrega: sessão e concorrência dos cards de andamento

- [x] Cards, rascunhos e estado de operação ficam separados por conta/prontidão, atividade e histórico da rotina. Leituras, gravações, exclusões e confirmações da sessão anterior não alteram a atual, não limpam seu rascunho nem liberam seus controles. A operação local já iniciada pode terminar, mas não dispara efeitos na interface da nova sessão.
- [x] Salvar, remover e atualizar após gravação usam bloqueio imediato além dos controles desabilitados. Confirmação de exclusão pode ser consumida apenas uma vez, inclusive depois de a operação terminar. Cancelamento/fechamento libera a confirmação; uma confirmação antiga não executa após troca de sessão ou bloqueio dos controles. Falha de salvamento mantém o texto e libera nova tentativa.
- [x] Cada leitura verifica sua versão e a sessão ativa antes de publicar resultados/erros. Gravações invalidam leituras anteriores; mudanças de sincronização durante uma operação aguardam sua conclusão, com nova consulta posterior. Falha de leitura preserva cards existentes e não apaga erros de operação. A recuperação de texto de um card removido remotamente só ocorre após leitura concluída com sucesso.
- Verificação: TypeScript e 67 testes de `TaskNotes` e `TaskEditor` passaram, sem avisos de chamadas `act` sobrepostas. Incluem troca de conta/atividade/prontidão/rotina, gravação e exclusão antigas com sucesso/falha, confirmação repetida/obsoleta, salvamento repetido e sincronização durante salvar/remover e durante a leitura posterior. Layout mantido. ADB não detectou celular; sem novo APK, instalação, navegador real ou teste no aparelho nesta entrega.
- Próximos três ajustes identificados em `TaskNotes`, dentro de mensagens, recuperação e acessibilidade: distinguir mensagem de falha ao salvar de falha ao remover (ambas ainda usam o retorno genérico de atualizar); oferecer tentativa específica para repetir uma exclusão confirmada que falhou, sem confundi-la com recarregar a lista; informar e anunciar discretamente qual operação dos cards está em andamento, especialmente a exclusão, que hoje apenas desabilita os controles.

## Entrega: mensagens, recuperação e andamento dos cards

- [x] Falhas inesperadas ao salvar explicam que o texto foi preservado e permitem repetir a gravação; falhas ao remover têm mensagem de remoção. Mensagens conhecidas de validação continuam específicas, sem expor detalhes técnicos. Erros de leitura ficam separados das operações.
- [x] Exclusão confirmada com falha mantém o identificador para “Tentar remover novamente”. A tentativa repete somente aquela remoção, sem abrir outro diálogo ou gravar rascunhos. Bloqueio imediato impede repetição concorrente. Leitura em segundo plano não apaga a tentativa; troca de conta/atividade descarta seu estado. Modo de consulta não oferece exclusão. Remoção concluída seguida de falha de atualização oferece somente leitura, sem repetir a exclusão.
- [x] Cards informam “Salvando anotação…”, “Removendo anotação…” e “Atualizando anotações…” conforme a etapa. Esses estados e o carregamento usam anúncio educado; erros usam alerta. O indicador de progresso desaparece ao terminar ou falhar. Controles mantêm seus nomes e a tentativa de remoção informa estado ocupado/desabilitado.
- Verificação: TypeScript e 72 testes de `TaskNotes` e `TaskEditor` passaram. Incluem mensagem específica com rascunho preservado, remoção com falha e tentativa única, conta e modo de consulta, remoção concluída seguida de falha de leitura e transições de progresso. ADB não detectou aparelho; sem novo APK, instalação, navegador real ou validação com leitor de tela nesta entrega.
- Próximos três ajustes identificados em `src/app/auth.tsx`, dentro de formulários e operações em andamento: bloquear e-mail e senha durante solicitações, para não perder alterações digitadas após envio; usar bloqueio imediato compartilhado entre entrar, criar conta e solicitar recuperação, além do estado visual; ignorar alertas, navegação e atualizações da tela após sua saída enquanto a solicitação termina. São ajustes locais de interface; recuperação com e-mail real e testes entre dois clientes continuam adiados.

## Entrega: campos, concorrência e foco da autenticação

- [x] E-mail, senha e nova senha ficam sem edição enquanto a solicitação está em andamento. Falhas preservam os valores e liberam a tentativa seguinte. Troca de modo continua bloqueada durante envio, também no manipulador da ação.
- [x] Login, cadastro, solicitação de recuperação e definição da nova senha compartilham bloqueio imediato por referência. Uma solicitação em andamento impede outra ação de autenticação na mesma sessão da tela. Ausência de configuração também impede chamadas pelos manipuladores.
- [x] Cada solicitação verifica a sessão de foco e seu identificador antes de mostrar alertas, aviso de recuperação, navegar ou liberar controles. Perder foco/desmontar invalida esses retornos. Ao retornar, uma nova sessão pode operar sem ser alterada por conclusão/erro da anterior. A solicitação já enviada ao serviço pode terminar; esta proteção é dos efeitos na interface, sem alterar o provedor ou cancelar autenticação no servidor.
- Verificação: TypeScript e 21 testes de `AuthScreen` e `AuthProvider` passaram. Incluem os quatro tipos de solicitação com falha, campos bloqueados, valores preservados, bloqueio entre login/recuperação, sucesso tardio após perda de foco, erro após perda de foco/desmontagem e operação atual preservada ao retornar. Nenhum e-mail real foi enviado pelos testes. ADB não detectou celular; sem novo APK, instalação, navegador real ou teste no aparelho.
- Próximos três ajustes identificados em `src/app/auth.tsx`, dentro de mensagens e acessibilidade: identificar e anunciar qual solicitação está em andamento (o indicador atual é o mesmo para entrar e solicitar recuperação); remover o aviso de recuperação anterior quando o endereço de e-mail mudar; substituir a orientação técnica de Supabase ausente por uma mensagem adequada para a pessoa usar o app offline. Recuperação com e-mail real e testes entre dois clientes continuam adiados.

## Entrega: andamento e avisos da autenticação

- [x] Login, cadastro, solicitação de recuperação e atualização de senha exibem mensagens próprias de andamento com anúncio educado. Durante recuperação, o estado ocupado pertence à ação “Esqueci minha senha”; Entrar permanece desabilitado sem apresentar indicador de login em andamento. Término/falha remove o progresso, mantendo a proteção contra retornos antigos.
- [x] Alterar o e-mail remove a orientação da recuperação anterior, sem limpar senha ou trocar o modo. Iniciar outra solicitação também remove o aviso antigo, evitando apresentá-lo como resultado de um novo pedido que falhou. Sucesso da nova recuperação apresenta orientação neutra novamente.
- [x] Autenticação sem configuração apresenta mensagem de indisponibilidade com orientação para continuar offline, sem expor URL/chave/Supabase como tarefa do usuário. Login e solicitação de recuperação ficam desabilitados; o uso local continua independente de conta.
- Verificação: TypeScript e 28 testes de `AuthScreen` e `AuthProvider` passaram. Incluem progresso das quatro ações, estado ocupado da recuperação, mudança de e-mail com senha preservada, nova solicitação com falha e autenticação indisponível. Sem envio de e-mail real; ADB não detectou celular. Sem novo APK, instalação, navegador real ou validação com leitor de tela nesta entrega.
- Próximos três ajustes identificados em `src/app/auth/callback.tsx`, dentro de autenticação, mensagens e acessibilidade: encerrar o indicador de carregamento quando um link é inválido, em vez de mantê-lo girando ao lado do erro; tratar rejeição inesperada de `exchangeCodeForSession` com mensagem segura e estado de falha, pois a promessa atual não tem captura; oferecer saída para a tela de autenticação após link inválido, para solicitar outro ou continuar pelo login. São correções locais do retorno de autenticação; testes com e-mail real continuam adiados.

## Entrega: falhas e saída do retorno de autenticação

- [x] Link inválido, erro informado pelo provedor e falta de configuração/código encerram o carregamento e apresentam orientação em região de alerta. Durante a validação, o texto anuncia progresso de forma educada e o indicador não duplica o anúncio.
- [x] Troca de código trata tanto erro retornado quanto rejeição inesperada. Mensagem técnica ou descrição recebida na URL não é exibida diretamente. Erro de rede reconhecido orienta verificar a conexão; outros erros usam orientação segura de link inválido. Nova URL limpa a falha anterior; respostas antigas não alteram a URL atual nem navegam após desmontagem.
- [x] Falhas oferecem “Voltar para entrar”, usando o botão compartilhado e destino fixo `/auth`. A pessoa pode continuar pelo login ou pedir recuperação, sem repetir automaticamente a troca de um código já usado. Confirmação válida e recuperação válida mantêm seus destinos existentes.
- Verificação: TypeScript e 40 testes em `AuthCallback`, `AuthScreen` e `AuthProvider` passaram. Incluem código ausente/inválido, descrição de erro, falta de configuração, rejeição inesperada/rede, navegação de saída, destinos de sucesso e respostas antigas após troca de código/desmontagem. ADB não detectou celular; sem novo APK, instalação, navegador real, leitor de tela ou envio de e-mail real nesta entrega.
- Próximos três ajustes identificados em `src/app/(tabs)/subjects.tsx`, dentro de acessibilidade e atualização em segundo plano: anunciar falha de leitura como erro separado da ação de repetir; informar estado ocupado e bloquear a ação de nova tentativa durante sua leitura; mostrar atualização discreta ao recarregar disciplinas já exibidas, mantendo os cards disponíveis. Recuperação com e-mail real e testes entre dois clientes continuam adiados.

## Entrega: carregamento e recuperação da lista de disciplinas

- [x] A falha da primeira leitura e a falha de atualização têm mensagens próprias com anúncio de alerta. A ação “Tentar novamente” fica em um botão separado.
- [x] O botão preserva seu nome acessível durante a leitura e informa que está ocupado e desabilitado. O bloqueio imediato impede uma nova tentativa antes de a interface atualizar.
- [x] A atualização anuncia “Atualizando disciplinas…” de forma discreta. Os cards carregados continuam disponíveis durante a leitura e após falha.
- Verificação automatizada com TypeScript e 390 testes em 37 suítes. Os testes novos cobrem falha inicial, tentativa repetida e preservação dos cards durante e após uma atualização com falha.
- [ ] Gerar um APK atualizado e validar no Android os fluxos de atividades, recorrências, notas, anexos, backup e uso offline. Conferir também os anúncios com leitor de tela. Validações de e-mail real, sincronização entre dois clientes e lembretes após reinício continuam adiadas.

## Entrega: carregamento e recuperação da lista de atividades

- [x] Falha inicial aparece como alerta no resumo. Falha de atualização aparece como alerta na lista e preserva a contagem. A ação de nova tentativa fica em um botão separado nos dois casos.
- [x] O botão “Tentar novamente” preserva seu nome acessível e informa que está ocupado e desabilitado até a leitura terminar. O bloqueio imediato é compartilhado com Disciplinas.
- [x] A lista anuncia “Atualizando atividades…” enquanto carrega dados em segundo plano. Os cards e o resumo que já estavam visíveis continuam disponíveis durante a leitura e após falha.
- Verificação automatizada com TypeScript e 391 testes em 37 suítes. Os testes cobrem recuperação após falha inicial, repetição bloqueada e preservação de cards e resumo durante uma atualização com falha. A validação no Android permanece pendente.
- Próximos três ajustes na tela inicial (`src/app/(tabs)/index.tsx`). Separar o alerta de leitura da ação de tentar novamente, indicar que a nova tentativa está em andamento e bloquear toques repetidos, e anunciar a atualização da rotina mantendo as aulas e atividades do dia disponíveis. Ao trocar de data, a tela deve exibir apenas informações daquela seleção.

## Entrega: carregamento e recuperação da rotina na tela inicial

- [x] A primeira leitura e a atualização têm alertas próprios. “Tentar novamente” é uma ação separada com nome acessível estável.
- [x] A nova tentativa indica andamento e fica desabilitada durante a leitura. O bloqueio imediato evita toques repetidos.
- [x] “Atualizando rotina…” anuncia a atualização em segundo plano sem esconder as aulas e atividades do dia. Ao trocar de data, os dados anteriores ficam ocultos e respostas atrasadas não alteram a nova seleção.
- Verificação automatizada com TypeScript e 393 testes em 37 suítes. Os testes cobrem falha inicial, bloqueio de nova tentativa, manutenção dos cards e mudança de data durante a leitura. A validação no Android permanece pendente.
- Próximos três ajustes na busca global de anotações (`src/app/notebooks.tsx`). Informar e bloquear nova tentativa enquanto a consulta estiver em andamento, associar o erro à etiqueta consultada para evitar avisos de um filtro anterior e esclarecer quando a lista continua mostrando resultados do filtro anterior após uma falha.

## Entrega: nova tentativa e resultados da busca global de anotações

- [x] A nova tentativa oferece nome acessível estável, informa estado ocupado durante a consulta e bloqueia toques repetidos imediatamente.
- [x] O erro de leitura pertence à conta e à etiqueta consultada. Trocar de etiqueta limpa o aviso anterior e invalida a consulta antiga. Os últimos resultados completos continuam disponíveis durante a transição.
- [x] O aviso distingue resultados do filtro anterior mantidos durante uma consulta daqueles mantidos após uma falha. A consulta bem-sucedida retira o aviso e mostra os resultados da etiqueta atual.
- Verificação automatizada com TypeScript e 394 testes em 37 suítes. Os testes cobrem tentativa pendente, troca de etiqueta após falha e recuperação com resultados completos. A validação no Android permanece pendente.
- Próximos três ajustes no caderno da disciplina (`src/app/subjects/[id].tsx`). Informar o estado ocupado e bloquear novas tentativas repetidas, distinguir falha na abertura inicial de falha na atualização de um caderno já aberto e usar o estado da consulta ativa para encerrar o indicador ao sair ou trocar de caderno.

## Entrega: abertura e atualização do caderno da disciplina

- [x] O botão “Tentar novamente” anuncia seu estado ocupado e desabilitado durante a leitura. O bloqueio imediato evita consultas repetidas.
- [x] A falha de abertura tem aviso próprio. Se uma atualização falhar, o aviso informa que o conteúdo anterior foi mantido. “Disciplina não encontrada” aparece após uma leitura bem-sucedida que confirma a ausência.
- [x] O indicador acompanha a consulta ativa e termina ao perder o foco ou trocar de caderno. Respostas atrasadas não alteram a tela, e o conteúdo já aberto continua disponível durante a atualização.
- Verificação automatizada com TypeScript e 396 testes em 37 suítes. Os testes cobrem falha inicial, nova tentativa, disciplina ausente, falha na atualização e respostas antigas após troca de caderno ou perda de foco. A validação no Android permanece pendente.
- Próximos três ajustes na lixeira de anotações (`src/app/note-trash.tsx`). Indicar e bloquear novas tentativas de leitura e de restauração enquanto estiverem em andamento, distinguir falha inicial de falha ao atualizar uma lista já carregada e impedir que uma restauração concluída depois de sair da lixeira abra a anotação automaticamente.

## Entrega: leitura e restauração na lixeira de anotações

- [x] Os botões de nova tentativa de leitura e de restauração mantêm nomes acessíveis, indicam estado ocupado e bloqueiam toques repetidos.
- [x] A falha inicial e a falha de atualização têm alertas próprios. Uma atualização com falha preserva a lista carregada. O estado vazio só aparece após uma leitura concluída.
- [x] Uma restauração iniciada na lixeira pode terminar depois que a tela perde o foco. A anotação é removida da lista e pode ser sincronizada, mas a abertura automática só ocorre se a sessão de foco original ainda estiver ativa.
- Verificação automatizada com TypeScript e 398 testes em 37 suítes. Os testes incluem tentativas repetidas, falhas de leitura e restauração concluída após perda de foco, sem redirecionamento. A validação no Android permanece pendente.
- Próximos três ajustes em Configurações (`src/app/(tabs)/config.tsx`). Anunciar mudanças de status da sincronização, indicar o estado ocupado e bloquear pedidos repetidos de saída da conta, e substituir a instrução técnica de configuração do Supabase por orientação para continuar usando o app offline.

## Entrega: acessibilidade da sincronização e saída da conta

- [x] O status da sincronização fica em uma região de anúncio educado, incluindo progresso e conclusão.
- [x] “Sair da conta” mantém seu nome acessível durante a operação, indica estado ocupado e bloqueia pedidos repetidos imediatamente. Uma falha permite tentar novamente e as mensagens de resultado da saída são preservadas.
- [x] Quando a nuvem está indisponível para o visitante, Configurações orienta continuar offline e explica onde os dados ficam. A entrada na conta permanece desabilitada nesse estado.
- Verificação automatizada com TypeScript e 401 testes em 38 suítes. Os testes incluem transições de sincronização, saída com falha e nova tentativa, e orientação offline. A validação no Android e com leitor de tela permanece pendente.
- Próximos três ajustes em Backup e restauração (`src/app/backups.tsx`). Indicar quando um cancelamento já foi solicitado e bloquear repetições do pedido, informar quando a seleção de um arquivo foi cancelada e preservar a prévia anterior, e informar o andamento e o resultado ao tentar limpar arquivos temporários novamente.

## Entrega: cancelamento e limpeza em Backup e restauração

- [x] O pedido de cancelamento tem um aviso de andamento e o botão fica desabilitado até a operação terminar. O cancelamento concluído continua sendo um resultado normal.
- [x] Fechar a seleção sem escolher um arquivo gera um aviso e preserva a prévia ou o backup já preparado.
- [x] A nova tentativa de limpeza informa seu progresso, bloqueia outra tentativa e distingue a remoção concluída de arquivos que ainda precisam ser removidos. A limpeza não volta a importar dados nem substitui o backup atual.
- Verificação automatizada com TypeScript e 403 testes em 38 suítes. Os testes cobrem cancelamento pendente, prévia preservada e limpeza com falha e recuperação. A validação no Android permanece pendente.
- Próximos três ajustes em Backup e restauração. Identificar a ação desde o início (criar, escolher, salvar ou restaurar), controlar quando o cancelamento é possível pela etapa da operação, e explicar qual ação falhou e pode ser repetida sem refazer uma etapa concluída.

## Entrega: etapas e recuperação de erros em Backup e restauração

- [x] A interface identifica a ação em andamento mesmo quando o texto de progresso da etapa muda. Criação, seleção, cópia, restauração, confirmação e limpeza têm mensagens próprias.
- [x] A ação de cancelar acompanha a etapa. O seletor nativo é encerrado por seus próprios controles. A conferência e a preparação permitem cancelar. A gravação definitiva, a confirmação da cópia e a limpeza não oferecem essa ação.
- [x] Falhas indicam qual ação repetir. Se a cópia externa já foi salva e só o registro local falhou, a tela permite repetir apenas a confirmação, sem gravar outro arquivo.
- Verificação automatizada com TypeScript e 405 testes em 38 suítes. Os testes cobrem a mudança entre etapas canceláveis, a recuperação da confirmação sem nova cópia e a preservação do estado de anexos quando o registro local falha.
- Próxima etapa recomendada para a versão de testes. Gerar e instalar um APK assinado com a chave original, validar atividades, recorrências, notas e anexos offline, e conferir backup, restauração e os anúncios de andamento no Android com leitor de tela.
