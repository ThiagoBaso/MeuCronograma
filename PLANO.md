# Plano do MeuCronograma

**Correções iniciais da revisão:** Home, atividades e disciplinas distinguem primeira carga, erro com nova tentativa e atualização com dados anteriores; respostas antigas não substituem a seleção atual. Atividades e disciplinas distinguem o resultado da gravação de falha posterior de leitura. Disciplina, horários e fila local são gravados em uma transação, com rollback em falhas e validação de pertencimento. Os demais pontos da revisão continuam pendentes.

**Revisão incremental em 20/12:** a lista de disciplinas sem itens ativos agora oferece criação direta; histórico com falha de leitura não aparece como vazio; referência inversa com falha mantém o destino e oferece repetir a inserção, separada da atualização das páginas. TypeScript e 207 testes passaram. Próximos pontos estão em `REVISAO_ESTADOS_MENSAGENS.md`. O aparelho não foi detectado pelo ADB nesta entrega.

**Entrega seguinte da revisão:** lista sem atividades pendentes oferece criação contextual; falhas de abertura do histórico e de outras páginas têm mensagens e novas tentativas próprias, preservando o texto e o destino solicitado. Página ausente não abre uma rota inválida. TypeScript e 43 testes das duas suítes afetadas passaram; não houve instalação ou teste em aparelho porque o ADB não detectou celular. A revisão registra os próximos três pontos e mantém os demais grupos parcialmente resolvidos.

**Favoritos, cadernos e etiquetas:** orientação de favoritos alinhada ao menu atual, acesso às disciplinas no estado sem cadernos e distinção entre gravação de etiqueta e falha posterior ao atualizar a lista. Recuperar essa lista não repete a gravação; alterações sobre a lista desatualizada ficam bloqueadas até a leitura funcionar. TypeScript e 38 testes das suítes afetadas passaram. O aparelho não foi detectado pelo ADB. Próximos ajustes de mensagens e acessibilidade constam em `REVISAO_ESTADOS_MENSAGENS.md`.

**Revisão de sincronização e mensagens:** chamadas simultâneas aguardam a sincronização em andamento; a saída protege pendências e informa limpeza local incompleta. Erros conhecidos recebem orientação em português e detalhes internos inesperados são ocultados. Alertas e confirmações de atividades, disciplinas e autenticação usam suporte ao navegador. A autenticação na web ainda não está habilitada; testes entre aparelhos e recuperação de senha real permanecem adiados.

**Compartilhamento de anotações:** o menu de três pontos oferece PDF para leitura e pacote ZIP próprio para cópia editável, com escolha de incluir subpáginas. O PDF apresenta imagens e nomes dos demais anexos; o pacote inclui os arquivos locais. A importação ocorre na disciplina escolhida e cria novos IDs, preservando dados existentes e a fila de sincronização. Referências a páginas fora do pacote tornam-se texto; etiquetas e histórico não são incluídos. A preparação e a importação funcionam offline, e arquivos ausentes impedem a criação de um pacote incompleto. O pacote é distinto do backup completo; seu checksum verifica integridade, não autenticidade. Na web, o PDF usa a impressão do navegador para salvar em PDF. Limites: 512 MB por pacote, 1.000 páginas e 50 MB de imagens por PDF. Compartilhamento por link e edição conjunta continuam para depois.

**Abertura:** tela inicial azul inspirada na referência aprovada, com calendário e mensagem de boas-vindas. A tela nativa usa um calendário transparente, e a visualização de boas-vindas fica visível por pelo menos 1,2 segundo após sua apresentação. A navegação aparece depois desse intervalo e quando a inicialização local e a aparência estão prontas, sem depender de internet. A abertura e a transição para a Home foram conferidas no Motorola após instalar a atualização.


**Atualizado em:** 18/12/2026
**Status:** editor por blocos, organização, recuperação, anexos, backup completo e sincronização paginada implementados. O APK Android abre e edita offline. Login, sessão persistente e envio/recuperação de anexos no Supabase real foram conferidos no Motorola via ADB; as políticas de isolamento foram verificadas no Postgres. A transferência completa entre dois clientes reais e a recuperação por e-mail continuam adiadas pelo usuário. O Auth ainda requer resolver a proteção contra senhas vazadas antes do lançamento público.

## Objetivo

Construir o MeuCronograma como um organizador pessoal simples de usar, confiável sem internet e preparado para evoluir para produção e monetização. O produto deve servir para estudos e para a rotina do dia a dia. A prioridade continua sendo definir e fazer o núcleo funcionar bem antes de ampliar a implementação.

## Direção ampliada em definição

- Além de estudos e matérias, o app deve comportar tarefas pessoais do cotidiano.
- O usuário confirmou que quer contemplar tarefas pontuais e recorrentes.
- Para cada rotina recorrente, a pessoa poderá escolher o que fazer com uma ocorrência não concluída: mantê-la pendente/atrasada ou marcá-la como não concluída e seguir para a próxima ocorrência.
- Cada data prevista deve ter uma ocorrência própria com estado e histórico, independentemente dessa preferência. Isso permite relatórios futuros de conclusão e evita sobrescrever ocorrências anteriores.
- A ampliação foi autorizada e implementada em etapas: disciplinas e atividades opcionais; recorrência e histórico por ocorrência; cards de anotações livres de andamento.
- Manter o nome **Disciplina** para os dois usos. No topo do cadastro, o seletor entre **Matéria** e **Cotidiano** define os campos apresentados. Matéria inclui professor e horários de aula; Cotidiano usa nome e cor, para exemplos como Trabalho, Saúde, Casa e Alimentação.
- A escolha de disciplina no cadastro de atividade será opcional. Atividades sem vínculo devem aparecer no agrupamento **Sem disciplina**.
- **Decidido:** atividades sem disciplina devem armazenar `subject_id = null`. "Sem disciplina" será um agrupamento da interface, sem criar uma disciplina especial no banco.
- **Decidido:** oferecer arquivamento de disciplinas para ocultá-las da lista principal, preservando os registros e seus vínculos com atividades e ocorrências para relatórios futuros. Arquivamento não deve apagar nem converter o histórico em "Sem disciplina". Permitir consultar e restaurar disciplinas arquivadas, manter atividades pendentes visíveis e interromper novas ocorrências e aulas futuras durante o arquivamento. O arquivamento não deve alterar retroativamente a taxa de conclusão. Ao restaurar, retomar aulas e recorrências a partir da restauração, sem gerar atrasos referentes ao período arquivado.
- Tarefas recorrentes precisam separar a definição da rotina de suas ocorrências por data, cada uma com estado e histórico. A preferência por manter uma ocorrência pendente ou encerrá-la como não concluída deve pertencer à rotina. As regras iniciais aprovadas estão detalhadas abaixo; notificações e detalhes dos relatórios ficam para definição futura.

## MVP atual e ampliação planejada

- Cadastro e edição de disciplinas dos tipos Matéria e Cotidiano, com professor e vários horários semanais para matérias.
- Agenda inicial por dia, com navegação entre datas e exibição das aulas e atividades daquele dia.
- Cadastro, edição, conclusão, reabertura, exclusão e filtro de atividades, com disciplina e data opcionais. Horário opcional quando houver data.
- Arquivamento e restauração de disciplinas, mantendo atividades e seus vínculos.
- Recorrência diária, por dias da semana ou mensal, com término opcional, tratamento de pendências e histórico por ocorrência.
- Cards de anotações livres de andamento vinculadas à atividade/ocorrência, com consulta conjunta pelo histórico da rotina.
- Página de cada disciplina com nome e edição no topo, busca e lista de páginas de anotações de aula. Os cards de disciplinas e as aulas da Home abrem essa mesma página.
- Criação, edição e exclusão de anotações de disciplina com título e conteúdo, funcionamento offline e fila de sincronização.
- Uso como visitante, sem exigir conta ou internet.
- Conta por e-mail e senha, recuperação de senha e sincronização em nuvem.

Notas sem vínculo com uma disciplina, importação de dados de instituições, login Google e pagamentos ficam fora do escopo atual. As anotações de aula por disciplina foram adicionadas ao escopo a pedido do usuário, além dos cards de andamento de atividades.

## Decisões técnicas

- **Plataforma inicial:** Android, usando Expo e React Native.
- **Prévia web para desenvolvimento:** Metro configurado para WebAssembly e os cabeçalhos necessários ao SQLite. Abertura, cadastro de disciplina, persistência após recarregar e acesso ao caderno verificados no Chrome em modo visitante. A versão web completa continua pendente: adaptar confirmações `Alert.alert`, autenticação/links e cache dos arquivos para abertura offline. Isso não altera a prioridade do MVP Android.
- **Offline-first:** SQLite local é a fonte de dados usada pelo app. Criar, editar e consultar o núcleo do produto não depende da rede.
- **Nuvem:** Supabase Auth e Postgres para contas e sincronização. A nuvem complementa o modo local; não substitui o funcionamento offline.
- **Fila de sincronização:** alterações locais aguardam conexão e são enviadas ao entrar no app, voltar ao primeiro plano ou recuperar a conexão. Configurações também oferece sincronização manual.
- **Conflitos:** vence o registro com `updated_at` mais recente; em empate, vence a nuvem.
- **Ocorrências geradas:** usam IDs determinísticos por rotina e data. Uma geração automática não deve sobrescrever uma edição ou conclusão explícita recebida de outro aparelho. A política de última edição continua valendo entre alterações explícitas.
- **Migração do visitante:** ao entrar numa conta, preservar tanto os dados locais quanto os já existentes na conta. Duplicatas podem permanecer nesta primeira versão.
- **Saída da conta:** sincronizar alterações pendentes antes de sair e remover do aparelho os dados locais pertencentes à conta.
- **Credenciais:** somente a chave pública/publicável do Supabase pode estar no app. Nunca incluir `service_role` no cliente.

## Direção visual

Usar o Figma MeuCronograma como referência para Home, disciplinas, atividades e formulários. A Home atual ainda está em avaliação: primeiro visualizar com dados reais de exemplo e depois decidir se deve voltar ao desenho anterior. O seletor de tema deve permanecer compacto, com faixa cinza, círculos de cor e anel azul na seleção.

O usuário pediu confirmação antes de mudanças maiores no layout. As três etapas mantêm a estrutura atual das telas e acrescentam os controles necessários às funcionalidades aprovadas. O histórico da rotina usa o modal existente; a seção Andamento foi incluída nos detalhes da atividade.

Em 12/12, o usuário pediu e autorizou uma edição de atividade mais compacta. Ao abrir uma atividade existente, título e descrição ficam visíveis, as outras configurações começam recolhidas em uma barra com resumo e os cards de andamento ficam logo abaixo. O cadastro novo mantém as configurações abertas. O botão de salvar fica no rodapé fixo; o editor de uma nova anotação abre sob demanda pelo botão Adicionar. Caixas externas redundantes foram removidas do seletor de tema e do editor de notas, com ações dos cards compactadas no cabeçalho. Recolher configurações preserva os valores e os rascunhos.

O usuário também autorizou uma página de disciplina inspirada na organização de páginas do Notion: retirar o lápis dos cards, abrir o caderno ao tocar na disciplina e nas aulas da Home, manter Editar no topo e listar as anotações abaixo. A implementação mantém a identidade do app, com páginas de título e texto simples e uma lista sem caixas sobrepostas.

Em 14/12, o usuário pediu a remoção do botão fixo **Salvar anotação** nas páginas do caderno. O editor passa a salvar automaticamente no SQLite após uma breve pausa na digitação, ao voltar e ao enviar o app para segundo plano. Novas páginas vazias não geram registro; conteúdo sem título usa **Sem título**. Falhas preservam o texto e oferecem nova tentativa, mantendo a página aberta enquanto houver alterações não salvas. Cards de andamento das atividades mantêm seu fluxo próprio de adição.

Em 15/12, o usuário pediu uma apresentação mais limpa do caderno: ocultar o professor e a quantidade de anotações na página da disciplina; usar o nome da disciplina no cabeçalho do editor e retirar o nome repetido do documento. O salvamento automático passa a ser silencioso, sem mensagens de andamento ou sucesso entre título e conteúdo. Apenas falhas exibem um aviso com nova tentativa, fora da área de escrita, logo abaixo do cabeçalho.

Depois da entrega dos anexos, o usuário pediu espaço livre ao final da página para rolar e escrever com a última linha perto do centro da tela. O editor passou a reservar aproximadamente metade da área visível, acompanhando o tamanho da tela e a abertura do teclado. No Android, também compensa a parte coberta pelo teclado quando a WebView mantém sua altura original. O ajuste é somente visual: não acrescenta blocos, quebras de linha ou dados salvos. Foi conferido no Motorola via ADB com teclado aberto e fechado, e em uma nota longa no Chrome isolado em duas alturas, com texto e quantidade de blocos preservados após recarregar. TypeScript passou. Na sequência, o usuário autorizou o backup completo com anexos e a paginação da sincronização, detalhados abaixo.

## Evolução do caderno

1. **Editor por blocos.** Menu `/`, inserção por **+**, estilos em trechos do texto, títulos, listas, checklists, seções recolhíveis, destaques, citações, código e divisórias. Ações por bloco e desfazer/refazer. O BlockNote é renderizado no navegador e empacotado pelo Expo para a WebView no Android.
2. **Organização.** Subpáginas, links internos e referências de volta, sumário, favoritos, busca entre disciplinas, etiquetas, modelos, lixeira e histórico de versões.
3. **Materiais e portabilidade.** Imagens e PDFs disponíveis localmente, outros anexos, tabelas, fórmulas, exportação e importação.
4. **Dados e colaboração.** Visões das atividades existentes dentro do caderno e, em etapa posterior, coleções, comentários e edição compartilhada.

A versão 6 do SQLite e a migration `202612150001_subject_note_documents.sql` acrescentam o documento estruturado da nota. A primeira edição converte o texto anterior em parágrafos literais. A busca mantém um texto derivado dos blocos. A sincronização por página usa a edição mais recente, com migração remota e atualização coordenada dos clientes antes de ativá-la.

Em 16/12, foi implementada a primeira parte da organização. Cada nota pode ter subpáginas na mesma disciplina, com criação por **+ Subpágina**, lista de filhas e navegação pelas páginas anteriores. O caderno mostra as páginas principais e a busca inclui todas as subpáginas. O botão **Vincular página** permite buscar notas da conta por título ou disciplina e inserir links no conteúdo, inclusive para outra disciplina. O endereço usa o ID da nota e continua válido após renomeá-la. O rótulo inserido no texto é editável e não é renomeado automaticamente.

A migração local 7 e a migration `202612160001_note_hierarchy.sql` adicionam o vínculo de página principal. Notas existentes continuam na raiz. A criação de uma subpágina salva sua página principal primeiro, usando **Sem título** caso esteja vazia. Excluir uma página preserva as filhas, que passam a aparecer na raiz. Vínculos recebidos fora de ordem pela sincronização são resolvidos entre notas da mesma conta e disciplina.

As duas partes seguintes foram autorizadas e implementadas: **favoritos e busca geral**, seguidos de **sumário e referências de volta**. O acesso **Anotações** na aba Disciplinas reúne páginas de todos os cadernos, incluindo subpáginas e disciplinas arquivadas. A busca combina título, conteúdo e nome da disciplina, sem distinguir acentos ou maiúsculas, e pode ser filtrada por favoritas. A estrela no cabeçalho alterna o favorito; em uma página nova, salva primeiro a nota, usando **Sem título** caso esteja vazia. A migração local 8 e a migration `202612160002_note_favorites.sql` acrescentam a data de favorito, preservando documentos, hierarquia e fila de sincronização.

O **Sumário** é derivado dos títulos dos blocos e permite navegar até eles. **Referências a esta página** lista as outras notas da mesma conta que contêm links para a página aberta, inclusive de outras disciplinas, com os nomes atuais. As duas seções começam recolhidas e só aparecem quando há itens. As referências são calculadas a partir dos documentos locais, sem tabela adicional, e ignoram notas excluídas. Os recursos funcionam offline. Etiquetas e modelos continuam pendentes; materiais e portabilidade permanecem na etapa posterior.

A verificação desta entrega passou em TypeScript, 80 testes e exportação dos bundles web e Android. No Chrome com perfil temporário isolado, foram conferidos sumário até título distante, persistência do favorito após recarregar, referência de volta abrindo a origem, busca por disciplina e conteúdo sem acentos e filtro/remoção de favoritas. A captura de tela do editor também foi revisada. O ADB estava sem aparelhos conectados; as novas funções ainda precisam ser conferidas no Android. Os testes de sincronização usam transporte simulado, e as novas migrations continuam pendentes no Supabase real.

Na sequência, o usuário autorizou **lixeira e histórico de versões**, para recuperar páginas e conteúdos alterados por engano antes de ampliar o editor. A lixeira reúne páginas excluídas de todos os cadernos da conta, inclusive disciplinas arquivadas, e fica no cabeçalho de **Disciplinas → Anotações**. Não há expiração nem exclusão definitiva nesta entrega. Restaurar preserva o ID, os links, o conteúdo, o favorito e o histórico. Filhas de uma página excluída permanecem acessíveis na raiz e retomam a hierarquia se a principal for restaurada. Registros já excluídos logicamente também podem ser recuperados.

O histórico abre pelo ícone no cabeçalho do editor, após salvar o rascunho. Lista versões imutáveis com data, título e motivo, permite prévia dos blocos sem edição e pede confirmação antes de restaurar. O conteúdo substituído é preservado para permitir desfazer a restauração. A operação altera apenas título/conteúdo e rejeita restauração caso a nota tenha sido alterada desde a abertura do histórico.

O primeiro salvamento de uma nota nova registra sua versão inicial. Alterações seguintes preservam estados anteriores em intervalos de pelo menos cinco minutos; **Guardar versão atual** permite antecipar um registro. Conteúdos iguais ao último registro não geram cópias. Exclusão, restauração e substituição por uma edição da nuvem preservam o estado anterior sem aguardar esse intervalo. As notas existentes passam a ter histórico na primeira edição ou registro manual após a atualização; o app não inventa versões de edições passadas.

A migração local **9** cria `subject_note_versions` e amplia a fila de sincronização sem mudar páginas ou entradas pendentes. A migration **`202612160003_note_recovery.sql`** cria a tabela remota, vínculo com página e proprietário, políticas de acesso e proteção contra alteração de versões. As versões seguem após a página no envio e recebimento, são transferidas com os dados do visitante ao entrar numa conta e acompanham a limpeza do cache ao sair. Tudo funciona primeiro no SQLite, sem exigir internet. A nuvem real continua pendente de configuração e aplicação das migrations.

A recuperação passou em TypeScript e **92 testes**, incluindo migração interrompida, agrupamento e deduplicação, documentos formatados, isolamento por conta, restauração desatualizada, falha de escrita com rollback, recuperação de páginas/subpáginas e sincronização simulada com conflitos. Os bundles web e Android foram exportados. No Chrome isolado a 390 px, foram conferidos registro manual, prévia, restauração e recarregamento, recuperação do conteúdo substituído e lixeira com ID/favorito preservados. As capturas de tela foram revisadas. O celular apareceu no ADB, mas estava bloqueado; a validação destas funções no aparelho permanece pendente de desbloqueio.

Após a revisão visual do editor no navegador e no Motorola, a barra ganhou um botão **+ Bloco** e o menu passou a ter tamanho limitado, rolagem própria e ícones. A formatação aparece ao selecionar texto. A WebView recebe atualizações depois de confirmar que está pronta, para evitar a falha constatada no Expo Go ao abrir uma anotação.

Após a entrega da lixeira e do histórico, o usuário confirmou a validação no celular, sem problemas relatados. Essa confirmação é do usuário e complementa os testes automatizados e no navegador descritos acima; não representa uma nova execução pelo agente no aparelho. Etiquetas e modelos seguem como melhorias de organização, sem impedir a integração em um Supabase de testes. Backup e paginação foram implementados na etapa descrita abaixo. A consulta remota continua completa em páginas; sincronização incremental permanece como evolução posterior. O login web ainda precisa de armazenamento de sessão e redirecionamento próprios do navegador caso passe a fazer parte do escopo.

### Anexos locais: imagens, PDFs e outros arquivos

O usuário autorizou antecipar os anexos antes da integração com o Supabase. A entrega permite inserir **Imagem** e **Arquivo** pelo menu `/` ou **+ Bloco**, além de ações no menu de três pontos. As imagens aparecem entre os blocos e os arquivos mostram nome, tamanho e ação de abertura/download. A estrutura visual anterior foi preservada. Formatos de prévia: JPG, PNG, WebP, GIF e AVIF; outros formatos podem ser anexados como arquivos. Os limites iniciais são 10 MB por imagem e 25 MB por arquivo.

A migração local **10** cria `local_note_attachments`, sem alterar notas, versões ou fila de sincronização. Os bytes ficam em uma cópia durável no diretório de documentos do app no Android e em IndexedDB no navegador. O documento mantém IDs estáveis e metadados de apresentação, sem caminhos locais nem binários embutidos. Cancelar o seletor não materializa uma nota vazia; uma importação explícita pode salvar a página como **Sem título**. Falhas na importação removem apenas a nova cópia, sem apagar arquivos anteriores.

As imagens carregam perto da área visível. O Android abre arquivos no visualizador do sistema; a web baixa a cópia local. Remover um bloco preserva seu arquivo e registra uma versão imediatamente para permitir restauração. Lixeira e prévias do histórico mantêm o acesso aos anexos. Não há limpeza automática nem exclusão definitiva de arquivos nesta entrega.

Os anexos são isolados por proprietário e acompanham a transferência de visitante para conta. Na entrega inicial, os bytes eram somente locais e exigiam backup externo antes de limpar o cache. A sincronização privada de metadados e arquivos foi acrescentada na etapa de 17/12 descrita abaixo: o envio confirmado também protege a saída da conta. Tabelas, fórmulas, etiquetas e modelos continuam pendentes.

Foram necessários o seletor nativo `expo-document-picker` e uma dependência direta de `expo-file-system`. A verificação no Motorola revelou que o cache compartilhado do seletor no Expo Go fica fora do diretório da experiência. A importação Android passou a ler a URI concedida pelo seletor e copiar diretamente para o diretório do app. Isso foi conferido com imagem PNG e PDF no aparelho.

A entrega passou em TypeScript e **101 testes**. No Chrome com perfil isolado a 390 px, foram verificados inserção de imagem e PDF, comando `/arquivo`, persistência após recarregar, download sem rede com os bytes originais, remoção/restauração pelo histórico e cancelamento. No **moto g86 5G via ADB**, foram conferidos seleção/importação, exibição da imagem e PDF aberto no visualizador do sistema. Depois de remover somente os arquivos de origem criados para teste em Downloads, a nota foi reaberta e a imagem e o PDF continuaram acessíveis por suas cópias internas. Foi criada uma nota de desenvolvimento **Validacao de anexos** em Biologia para essa conferência; os registros anteriores foram preservados. A abertura offline de um aplicativo instalado e iOS continuam sem validação nesta entrega.

### Backup completo e paginação da sincronização

O acesso **Configurações → Backup e restauração** permite criar um ZIP com disciplinas, horários, pausas, atividades, rotinas, cards de andamento, páginas/subpáginas, favoritos, lixeira, versões e todos os anexos locais do perfil. Funciona em modo visitante e sem internet. Não inclui senhas, sessão, caminhos do aparelho ou credenciais. O formato versionado usa SHA-256 para conferir os metadados e cada arquivo; um anexo ausente ou incompleto impede a criação de um backup completo.

Antes de restaurar, o app confere o arquivo e apresenta um resumo. A restauração adiciona cópias com novos IDs, preservando os registros anteriores, datas, estados e conteúdo. Reescreve referências entre registros, links internos, hierarquia, anexos e IDs determinísticos das ocorrências. Arquivos são copiados antes da transação; falhas desfazem as inserções e removem somente as novas cópias. Restaurar novamente o mesmo backup no mesmo perfil e aparelho não duplica os registros. Esse controle é local, acompanha a entrada do visitante na conta e não representa deduplicação entre aparelhos.

A migração local **11** adiciona o registro das restaurações e um índice da fila. A migração **12** registra quais anexos já estão em um backup externo confirmado. No Android, o usuário escolhe uma pasta e o app confere tamanho e SHA-256 da cópia salva. Na web e no compartilhamento do iOS, é necessária uma confirmação explícita após salvar fora do app. Somente anexos incluídos nessa cópia ficam liberados para a limpeza ao sair da conta, depois da sincronização dos textos; novos anexos continuam protegidos. O limite inicial é 512 MB por ZIP, 5.000 anexos, 100.000 registros e 32 MB de metadados. O ZIP não possui criptografia. Foram adicionados `fflate` para o arquivo e `expo-sharing` para o compartilhamento nativo.

A fila local é lida em lotes de **100 registros**, em ordem de dependência. O recebimento remoto usa páginas de até 100, ordenadas e continuadas por ID, sem `OFFSET`, incluindo exclusões lógicas e versões. A busca termina somente quando uma página vem vazia, mesmo se o servidor impuser um limite menor. Uma falha permite repetir a sincronização, preservando as páginas recebidas e as edições ainda pendentes. Continua sendo uma consulta completa em páginas, sem marcador incremental persistente. Não há mudança no schema remoto nesta etapa.

A verificação passou em TypeScript, **115 testes** e exportação dos bundles web e Android em `dist/backups`. Os testes usam SQLite real, ZIP real e transporte remoto simulado. Incluem restauração sem sobrescrita, remapeamento de recorrências/links/anexos, isolamento, migrações interrompidas, rollback, cancelamento, corrupção, deduplicação, mais de 1.000 registros remotos, limite remoto menor, falha entre páginas e edição durante envio. No Chrome isolado, foram conferidos exportação e restauração offline com imagem idêntica, preservação após recarregar, reimportação e rejeição de arquivo corrompido. No **moto g86 5G via ADB**, um backup real com três anexos foi salvo em **Downloads/MeuCronogramaBackups**, conferido e selecionado novamente para inspeção. A restauração no aparelho não foi executada para evitar cópias dos registros do usuário. iOS, aplicativo instalado offline e Supabase real continuam sem validação.

## Estado atual

- O app tem estrutura local com SQLite e repositórios para disciplinas, horários e atividades.
- As telas principais estão conectadas aos dados locais.
- Cadernos por disciplina implementados: acesso pela lista e pelas aulas da Home, edição da disciplina pelo topo, busca e páginas de anotações de aula. O mesmo formulário é compartilhado entre criação e edição de disciplinas.
- A rota de notas deixou de usar blocos de exemplo e passou a salvar páginas reais no SQLite. A migração local 5 preserva os dados e a fila existentes; a migration Supabase `202612120001_subject_notes.sql` está pronta e ainda precisa ser aplicada ao serviço real.
- Primeira etapa implementada: seletor Matéria/Cotidiano, vínculo nulo para atividades sem disciplina, data/horário opcionais e arquivamento/restauração. Os dados anteriores de disciplinas são migrados como Matéria.
- A migração local para a versão 2 preserva registros e fila de sincronização. A nova migration Supabase está pronta, mas não foi aplicada a um serviço real neste ambiente.
- Segunda etapa implementada: repetição diária/semanal/mensal, ocorrências independentes, edição individual ou das próximas, cancelamento individual, encerramento da repetição e histórico. A migração local 3 preserva dados e fila anteriores e registra períodos de arquivamento. A migration Supabase correspondente está pronta e ainda não foi aplicada a um serviço real.
- A data/hora efetiva de conclusão é registrada para futuros relatórios, sem inventar datas para conclusões de registros antigos.
- Terceira etapa implementada: cards de texto com data/hora de criação e atualização, edição, remoção e sincronização. Cada card pertence à atividade/ocorrência original. O histórico da rotina reúne anotações de todas as ocorrências, inclusive as canceladas.
- A migração local 4 preserva dados e fila existentes e cria a tabela de anotações. A migration Supabase `202612090003_task_notes.sql` está pronta, mas ainda não foi aplicada ao serviço real.
- Atividades canceladas com anotações saem das pendências e permanecem no histórico para leitura dos textos. Adicionar uma anotação não altera a conclusão; protege a ocorrência contra descarte automático. Uma conversão de atividade pontual em recorrente transfere as notas apenas para a primeira ocorrência, sem duplicá-las.
- Ocorrências com encerramento automático são classificadas como não concluídas após o dia previsto, inclusive ao reabrir o app offline. O histórico distingue concluídas, pendentes e não concluídas.
- Arquivamento preserva pendências até o próprio dia e suspende as datas posteriores. Na restauração, os dias inteiros arquivados não viram pendências. Conclusões e edições individuais explícitas são preservadas.
- Aulas ficam ocultas quando a disciplina está arquivada ou é do tipo Cotidiano. Trocar o tipo preserva professor e horários anteriores para uma eventual volta a Matéria.
- Atividades sem data permanecem na lista de atividades, depois das datadas; não aparecem na agenda de um dia específico.
- A estrutura de autenticação, sincronização e migration do Supabase está preparada; falta configurar um projeto Supabase para validar a conexão real.
- Existe uma ação de desenvolvimento para carregar dados de exemplo sem inseri-los automaticamente em instalações normais.
- O carregamento de exemplos usa `expo-crypto`, grava disciplinas sequencialmente para evitar transações sobrepostas e pode retomar uma carga parcial. O fluxo passou em teste com SQLite real; falta confirmar no aparelho.
- O seletor de cores foi ajustado para ficar menor a pedido do usuário.
- TypeScript passou na última verificação após as alterações recentes. A execução em aparelho depende de conseguir acessar os logs Android/ADB.

## Próximos passos

**Acessibilidade e cards:** nome e estado ocupado do botão principal preservados durante carregamento; erros de navegação das notas marcados como alertas; falha de leitura dos cards permite repetição e não aparece junto de estado vazio. TypeScript e 204 testes passaram. Validação real com leitor de tela e atualização no celular permanecem pendentes nesta entrega, pois o ADB não detectou aparelho.

**Versões, autenticação e andamento:** versão manual informa criação ou conteúdo já preservado; e-mail é validado antes de solicitar autenticação/recuperação; cards distinguem escrita concluída de falha de atualização, com repetição apenas da leitura. TypeScript e 201 testes passaram. Validações reais de e-mail continuam adiadas.

**Revisão de cancelamento e mensagens:** cancelamento de backup é um resultado normal; o resumo das atividades usa singular/plural; erro de favorito permite repetir a alteração solicitada. TypeScript e 197 testes passaram. Os demais pontos continuam em `REVISAO_ESTADOS_MENSAGENS.md`.

**Revisão de busca e histórico:** limpeza conjunta de busca e filtros implementada nos resultados vazios das listas de anotações. A busca global orienta sobre o uso de etiquetas pelos filtros. A prévia do histórico permite repetir uma falha e apresenta erro para versão indisponível; TypeScript e 194 testes passaram. Os demais ajustes permanecem discriminados em `REVISAO_ESTADOS_MENSAGENS.md`.

**Objetivo atual:** preparar uma versão completa para uso pessoal e testes com um grupo restrito de amigos. Priorizar os recursos já aprovados, a estabilidade do uso cotidiano, o funcionamento offline, a proteção dos dados e a instalação simples para o grupo. Preparativos específicos de lançamento comercial, monetização e escala ficam para uma fase posterior. A privacidade, o isolamento entre contas e a preservação dos dados continuam necessários também nos testes.

**Decisão do usuário:** relatórios de atividades recorrentes ficam para depois. Antes de implementá-los, definir o tratamento de ocorrências pendentes, atrasadas e canceladas na taxa de conclusão.

**Lembretes de atividades:** opções desativado, no horário, ou 5, 10, 15, 30 minutos ou 1 hora antes, para atividades pontuais e recorrentes. A configuração é salva localmente, sincronizada com a conta e incluída nos backups. O agendamento ocorre no aparelho e funciona offline; concluir, cancelar ou editar uma ocorrência atualiza seus avisos. A permissão de notificações é solicitada ao ativar o lembrete e, no Android, é oferecido acesso à configuração de alarmes exatos.

**Limites dos lembretes:** o aplicativo calcula até um ano de ocorrências sem materializá-las e agenda as próximas 400 no Android ou 60 no iOS, renovando a lista ao abrir ou usar o app. Se o aplicativo permanecer fechado até esgotar essa lista, ocorrências posteriores não serão avisadas até uma nova abertura. O Android pode atrasar avisos sem permissão para alarmes exatos; a web salva a preferência, mas não apresenta notificações. Validar entrega, reinício e permissões em dispositivos reais antes do lançamento.

**Teste Android:** no Moto G86, uma notificação pontual chegou no horário com o app em segundo plano e a permissão de alarmes exatos ativa. Uma ocorrência recorrente agendada foi concluída antes do horário e seu alarme foi cancelado. Na ativação inicial da permissão, um alarme previamente aproximado atrasou; a reconciliação foi corrigida para reagendá-lo quando a permissão muda e conta com teste automatizado. O usuário decidiu deixar para depois a validação após reiniciar o aparelho e os testes adicionais de recorrência; retomá-los antes do lançamento.

**Segurança antes do lançamento:** em 18/12/2026, `cross-spawn` foi atualizado de 7.0.6 para 7.1.2 e `terser` de 5.48.0 para 5.51.4 no lockfile. A auditoria npm deixou de apontar vulnerabilidades críticas ou altas, mantendo 22 alertas moderados relacionados a `glob` e `minimatch` e às ferramentas que os utilizam. A correção indicada pelo npm envolve mudanças incompatíveis de dependências: reavaliar versões compatíveis e sua exposição antes do lançamento, sem aplicar `audit fix --force`. O Supabase continua com a proteção nativa contra senhas vazadas desativada porque a organização está no plano gratuito e o recurso exige Pro ou superior; decidir e testar uma proteção efetiva no servidor antes do lançamento, sem depender de validação apenas no cliente.

**Busca no caderno:** o campo da disciplina pesquisa também nomes de etiquetas, sem diferenciar acentos ou maiúsculas. O botão de filtro ao lado restringe a lista a uma etiqueta usada naquela disciplina, combinando com o texto pesquisado e incluindo subpáginas. Etiquetas excluídas e dados de outras contas não entram no resultado. TypeScript e 140 testes passaram; o APK atualizado foi instalado no aparelho conectado.

**Editor de anotações:** cabeçalho compacto com ações agrupadas; barra fixa acima do título e das etiquetas, que rolam com o conteúdo. A seta ↙ permite escolher outra anotação e acrescentar nela uma referência à página atual, preservando uma versão anterior e evitando repetir uma referência já existente. A operação é local e entra na fila normal de sincronização. Validação: TypeScript, 139 testes, interface e rolagem no navegador isolado, e criação da referência inversa com abertura da página de destino.

**Preferência do usuário:** ao concluir uma entrega Android, se o celular estiver conectado via ADB, atualizar o aplicativo instalado preservando os dados. Testes no celular ficam a critério do pedido e das preferências já combinadas.

**Comunicação:** ao concluir uma implementação, informar o que ainda está pendente no plano e indicar o próximo passo recomendado, distinguindo os itens adiados pelo usuário.

**Revisão de estados e mensagens:** pontos identificados para correção conjunta estão em `REVISAO_ESTADOS_MENSAGENS.md`. A revisão foi baseada no código e não alterou o comportamento do aplicativo.

**Aparência:** Configurações → Aparência oferece Sistema, Claro, Escuro e temas personalizados. Cada tema tem base clara ou escura, prévia, cores primária e secundária e opções avançadas recolhidas para navegação, conteúdo, campos e superfícies, editor e estados. Cada grupo pode ser restaurado e as cores adicionais podem seguir o valor automático. A prévia avisa sobre combinações avançadas com pouco contraste e as combinações essenciais passam por validação. A escolha ativa fica no perfil deste aparelho. Os temas personalizados funcionam offline, acompanham a conta via sincronização e são incorporados ao entrar com dados de visitante. As migrações 16 e 17 do SQLite e as migrações `20261219012204_custom_themes.sql` e `20261219123824_advanced_theme_colors.sql` do Supabase adicionam a biblioteca e suas cores avançadas. O formato dos backups ZIP permanece na versão atual.

**Formulário de atividade:** disciplina, lembrete e repetição usam seletores compactos; data e horário ficam lado a lado, assim como lembrete, repetição e cor. As opções dos seletores e a paleta de cores abrem em pop-ups. O calendário permite selecionar a data da atividade e a data final da repetição; o horário insere os dois pontos automaticamente. Na edição, as configurações continuam recolhidas inicialmente e os cards de andamento permanecem disponíveis.

### Pendências obrigatórias antes do lançamento público

Registro solicitado pelo usuário em 17/12. Revisar esta lista antes de liberar o app ao público; os itens abaixo continuam abertos.

- [ ] Resolver a proteção contra senhas vazadas no Auth, considerando a exigência de plano Pro ou superior já registrada abaixo, sem contratar ou alterar plano automaticamente.
- [ ] Definir e aplicar no servidor as cotas de armazenamento por conta e os limites comerciais. Definir retenção e limpeza definitiva preservando os arquivos necessários ao histórico e à lixeira, com monitoramento de custos.
- [ ] Retomar e concluir os testes de transferência completa entre dois clientes reais e de recuperação de senha por e-mail, adiados pelo usuário.
- [ ] Configurar e validar o envio de e-mails de produção com SMTP próprio.

### Tabelas nas anotações — 17/12

O usuário autorizou a implementação. O caderno permite inserir uma tabela inicial de **3 × 3** pelo **+ Bloco**, pelo comando **`/tabela`** em um parágrafo ou pelo menu **Transformar em**. A primeira linha começa como cabeçalho. Ao selecionar uma célula e abrir os três pontos, é possível inserir uma linha abaixo, inserir uma coluna à direita, excluir a linha/coluna selecionada e ativar/desativar o cabeçalho. A última linha e a última coluna não são removidas por essas ações; para remover a tabela inteira, existe **Excluir bloco**. O layout do caderno foi preservado. As células mantêm uma largura mínima de leitura e a tabela rola horizontalmente dentro da página. Uma tabela inserida no fim ganha um parágrafo depois dela para permitir continuar a escrita.

As tabelas usam o bloco nativo da versão instalada do BlockNote, dentro de `document_json`, sem alteração de schema SQLite ou Supabase. O conteúdo textual das células entra na busca, e os links internos participam das referências de volta. O histórico e o backup preservam a estrutura e a formatação. Ao restaurar um backup, os links nas células apontam para as novas cópias das páginas. A leitura valida estrutura, dimensões, spans e links, com limite de **10.000 posições por tabela** para limitar o processamento de conteúdo importado ou remoto. Clientes antigos sem esse bloco precisam ser atualizados antes de abrir notas com tabelas. `@tiptap/pm` foi declarado como dependência direta na mesma versão já instalada pelo editor, para usar os comandos públicos de edição de linhas e colunas; não houve atualização do BlockNote.

Verificação: **TypeScript e 135 testes em 14 suítes**, incluindo validação de documentos, busca/referências em células, histórico, sincronização com transporte simulado, restauração de ZIP com remapeamento de links e isolamento local por proprietário. No Chrome com perfil isolado, foram conferidos edição de células, inserção/remoção de linhas e colunas, cabeçalho, inserção por **+** e `/tabela`, rolagem horizontal sem alargar a página a **390 px**, escrita com rede desativada e persistência após recarregar. As capturas da versão estreita e desktop foram revisadas. O celular se desconectou do ADB; foi solicitada a reconexão e a validação desta etapa no aparelho permanece pendente.

O APK ARM64 atualizado foi gerado em `dist/android/MeuCronograma-1.0.0-arm64.apk`, com SHA-256 ao lado. A assinatura foi verificada e mantém o certificado das instalações anteriores. Os assets empacotados contêm o código e os estilos das tabelas. Instalação e teste desta atualização no celular aguardam sua reconexão; a geração do APK não equivale a validação no aparelho.

**Validação no aparelho em 18/12:** após a reconexão autorizada pelo usuário, o APK foi instalado como atualização no moto g86 5G via ADB, sem limpar os dados. A disciplina de teste anterior permaneceu disponível. Na nova nota manual **Tabela no celular**, foram conferidos inserção da tabela, digitação em células, controles de linhas/colunas e rolagem horizontal. Em modo avião com Wi-Fi desligado, foi escrito conteúdo adicional; após encerrar o processo e abrir novamente o APK, todas as células escritas foram conferidas e estavam preservadas. A conectividade foi restaurada ao final. Essa execução conclui a pendência de instalação e conferência básica das tabelas no Android, sem substituir os testes entre dois clientes e de recuperação por e-mail que continuam adiados.

**Decisão de 18/12:** o usuário deixou modelos de anotações para depois e autorizou etiquetas. Fórmulas, exportação de páginas e coleções com propriedades/visões continuam para etapas posteriores. As pendências de lançamento público acima não foram encerradas por esta entrega.

### Etiquetas de anotações — 18/12

Em cada anotação, **+ Etiquetas** abre a seleção e permite criar, renomear e excluir etiquetas. A exclusão é lógica e remove a etiqueta das listagens sem apagar as anotações. Na busca geral, o filtro horizontal combina etiqueta, texto e favoritas. Criar uma etiqueta não a adiciona automaticamente à nota; selecione-a na lista. Tudo funciona localmente e as alterações entram na fila de sincronização.

A migração SQLite **14** cria as tabelas de etiquetas e vínculos e amplia a fila preservando registros pendentes. A migration **`202612180001_note_labels.sql`** foi aplicada ao projeto Supabase. As tabelas têm RLS, privilégios explícitos e vínculos por proprietário no servidor. O backup inclui etiquetas e seus vínculos, remapeando os IDs ao restaurar; backups anteriores continuam aceitos. Etiquetas e vínculos usam a regra existente de edição mais recente por registro; associações simultâneas podem produzir vínculos duplicados internamente, tratados como uma única etiqueta na interface. Clientes antigos não exibem etiquetas e devem ser atualizados.

Verificação: TypeScript e **138 testes**, incluindo SQLite real, sincronização simulada, isolamento local, migração interrompida, backup anterior e restauração com remapeamento. No Supabase real, uma transação com duas identidades temporárias confirmou leitura própria, isolamento de leitura e recusa de vínculo entre contas; a transação foi revertida. No navegador isolado, foi criada e aplicada uma etiqueta, conferida sua persistência após recarregar e o filtro geral. O Security Advisor manteve o aviso anterior sobre senhas vazadas. O usuário pediu testar o celular pessoalmente; não foi executado teste no aparelho nesta etapa.

### Anexos privados na nuvem — 17/12

Etapa autorizada: permitir recuperar imagens e arquivos da conta sem deixar o uso local dependente de internet. A migração SQLite **13** preserva os anexos anteriores e acrescenta SHA-256, confirmação de envio e disponibilidade local. As pendências permanecem no banco para nova tentativa. A sincronização envia primeiro páginas e versões, reserva os metadados e envia os bytes; somente confirma o envio depois de baixar e validar o arquivo remoto. Uma confirmação perdida permite repetir sem sobrescrever o objeto. A retomada é por arquivo completo, sem envio parcial por bytes.

A migration **`202612170003_note_attachment_storage.sql`** foi aplicada no projeto real. O bucket **`note-attachments`** é privado, limitado a 25 MB por objeto e ao tipo de armazenamento `application/octet-stream`; o tipo original fica nos metadados para exibição local. As políticas exigem usuário autenticado, metadados próprios e caminho exato `user_id/attachment_id`. Os vínculos com a página são validados por proprietário no servidor. Metadados são imutáveis e os objetos não podem ser sobrescritos ou excluídos pelo cliente, preservando histórico e lixeira. Não há URLs públicas no documento nem chaves de servidor no app.

O recebimento percorre metadados em páginas de até 100 e mantém cópias internas para abrir depois sem rede. Cache ausente ou truncado é recuperado na sincronização; a abertura de um anexo ausente também tenta sincronizar. Tamanho e SHA-256 são conferidos em cada transferência. Arquivos já presentes são conferidos por disponibilidade e tamanho durante as sincronizações seguintes, sem reler todo o acervo. O visitante continua local e seus anexos só são enviados ao entrar numa conta. A saída tenta sincronizar antes da limpeza e preserva anexos sem envio ou backup externo confirmado.

Verificação: **TypeScript e 124 testes em 13 suítes**, incluindo SQLite real em dois clientes simulados, falha após upload, repetição sem sobrescrita, corrupção, reparo de cache, migração interrompida e cancelamento por mudança de conta. No Postgres real, duas identidades temporárias verificaram isolamento de metadados e objetos, recusa de caminhos não reservados e imutabilidade; os dados da transação foram revertidos. No **MeuCronograma Teste**, no Motorola via ADB, uma imagem e um PDF foram enviados ao Storage real. As cópias locais de teste foram preservadas com outro nome para forçar o download; os arquivos recuperados tiveram SHA-256 idêntico. Esse teste identificou e corrigiu o comportamento de `File.move` do Expo, que altera a URI da instância e exigia ajustar a limpeza temporária. A disciplina **Teste nuvem** foi criada manualmente para a conferência. O APK independente foi recompilado com a implementação.

O Security Advisor não reportou avisos de banco/Storage nessa conferência, mas reportou **proteção contra senhas vazadas desativada no Auth**. A [documentação do Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) informa que o recurso exige plano Pro ou superior. Resolver antes do lançamento público; nenhum plano pago foi contratado ou alterado nesta etapa. Cotas totais por conta, limites comerciais, retenção/limpeza definitiva e monitoramento de custos também precisam ser definidos antes de oferecer anexos em produção. Não há coleta automática de arquivos antigos nesta entrega.

O bundle web também foi exportado em `dist/cloud-web`. O APK independente foi instalado como atualização no Motorola, e a nota offline anterior abriu com título, texto, imagem e PDF preservados após a migração. A conectividade do aparelho foi restaurada. As fontes e duplicatas temporárias criadas para o teste de nuvem foram removidas somente depois da conferência dos arquivos recuperados.

Continuam adiados os testes completos entre dois clientes reais e de recuperação por e-mail. O ensaio automatizado com dois bancos e o teste de recuperação de cache no mesmo celular não encerram esses itens.

### APK Android independente entregue

Em 17/12, foi gerado o APK release ARM64 **MeuCronograma**, com identificador `com.meucronograma.app`, assinatura local própria e JavaScript, HTML, fontes e estilos do editor incluídos. O comando `npm run android:apk` gera o APK e o SHA-256 em `dist/android`. A chave e suas credenciais ficam em `.android-signing/`, fora do Git e com acesso restrito ao usuário no Windows. Guardar uma cópia privada para assinar atualizações. A configuração de publicação na Play Store será tratada antes do lançamento.

No Motorola via ADB, o app foi instalado e aberto pela primeira vez com modo avião ativo, Wi-Fi desligado e sem encaminhamento de portas. Foram conferidos cadastro de disciplina, escrita e salvamento automático de anotação, importação/exibição de PNG, importação e abertura de PDF, criação e conclusão de atividade. Depois de remover apenas as fontes PNG/PDF criadas para o teste em Downloads e encerrar o processo, a anotação foi reaberta com texto e anexos preservados. O PDF interno abriu novamente no visualizador. A disciplina **Teste offline**, sua **Anotacao offline** e a **Atividade offline** pertencem somente à validação manual desse app em modo visitante. As instalações anteriores conservam seus próprios dados.

O APK passou na verificação de assinatura e inclui o bundle nativo e os arquivos DOM. O backup automático do Android está desabilitado e as permissões de acesso amplo a arquivos foram removidas. TypeScript e os **116 testes** passaram. Os testes Jest ignoram `.expo/` e `dist/` para evitar executar cópias de validação. O script trata os caminhos do prebuild/CMake no Windows e preserva os comandos de desenvolvimento existentes.

O comando definitivo também gerou um segundo APK com o mesmo certificado. A instalação como atualização preservou o título, o texto e os dois anexos da anotação de teste. A conectividade do Motorola foi restaurada ao final.

**Decisão de 17/12:** o usuário adiou a validação da transferência de registros entre dois clientes e da recuperação de senha por e-mail. Os testes continuam registrados como pendentes para serem retomados depois.

Em 17/12, após o cadastro e a confirmação pelo usuário, o Supabase registrou uma conta com e-mail confirmado e sessão ativa. No Motorola, o app mostrou a conta conectada e **Tudo sincronizado**. A sincronização manual terminou sem erro e a sessão permaneceu ativa após encerrar e reabrir o processo. Nesse teste, disciplinas, atividades e páginas na nuvem ainda estavam vazias. A transferência de registros entre dois clientes e a recuperação com e-mail real continuam pendentes.

1. A abertura offline com APK instalado e os fluxos de edição/anexos foram conferidos conforme a entrega acima. Retomar os testes entre dois clientes e de recuperação de senha quando o usuário decidir.
2. As migrations até `202612170003_note_attachment_storage.sql` foram aplicadas no projeto MeuCronograma em São Paulo. O `.env` local usa URL HTTPS e chave publicável. Testes no Postgres com duas identidades temporárias verificaram leitura e escrita próprias, isolamento, integridade dos vínculos e imutabilidade das versões. Os testes foram revertidos ao final. A API recusou leitura sem login nas oito tabelas. Após o cadastro das URLs no painel, o Auth real aceitou ambos os destinos do app e recusou um destino externo fora da lista. No Motorola com Expo Go, o Supabase recusou credenciais fictícias e um pedido de recuperação com endereço inválido. Também foi compilado e instalado o **MeuCronograma Teste** (`com.meucronograma.authcheck`), separado do armazenamento do Expo Go e conectado ao Metro por USB na porta 8091. Num lançamento a frio, o Android entregou `meucronograma://auth/callback` ao app instalado e a tela de retorno rejeitou um código inválido. O cadastro e a confirmação reais foram concluídos pelo usuário e conferidos no Supabase e no aparelho, conforme registrado acima. Ainda faltam recuperação com e-mail real, transferência de registros entre dois clientes atualizados e envio de e-mails de produção.
3. Avaliar a Home com dados e apresentar para confirmação qualquer proposta de mudança maior de layout.
4. Depois de estabilizar o núcleo, preparar relatórios e requisitos de produção, privacidade e monetização.

## Critério para ampliar o escopo

Antes de iniciar uma nova funcionalidade, registrar o problema do usuário que ela resolve, seu impacto no funcionamento offline, os dados envolvidos e se ela pertence ao MVP atual ou a uma fase posterior. Novas decisões do usuário prevalecem sobre este plano.

## Regras aprovadas para a ampliação

As regras abaixo estão implementadas; a validação no aparelho e na nuvem real continua pendente:

- **Cadastro Cotidiano:** nome e cor; horários definidos nas atividades.
- **Data e hora de atividades:** tarefas pontuais podem ficar sem data; horário opcional. Recorrentes precisam de data inicial.
- **Repetição:** diária, dias da semana e mensal, com término opcional. Datas como dia 31 usam o último dia disponível em meses menores.
- **Encerramento de ocorrências:** quando a rotina estiver configurada para encerramento automático, marcar a ocorrência como não concluída ao fim do dia previsto. A opção de manter pendente continua disponível.
- **Edição de recorrências:** escolher entre "somente esta" e "esta e as próximas", preservando o histórico passado.
- **Alcance da edição:** "esta e as próximas" vale para ocorrências de hoje ou futuras ainda não concluídas. Preservar outras exceções individuais e conclusões. A ocorrência selecionada recebe a alteração; edições de ocorrências passadas usam "somente esta".
- **Restauração de disciplina:** retomar aulas e recorrências a partir da restauração, sem criar atrasos durante o intervalo arquivado.

## Cards de andamento: anotações livres

O usuário aprovou e autorizou anotações livres em cards dentro dos detalhes de uma atividade para registrar seu andamento, inclusive em atividades recorrentes. A terceira etapa está implementada.

- Registros de andamento com texto, data e hora, apresentados em cards dos mais recentes para os mais antigos dentro da atividade.
- Nas recorrentes, o registro pertence à ocorrência; o histórico da rotina reúne as anotações das ocorrências sem copiá-las entre datas.
- **Decidido:** os cards são anotações livres de texto, sem checklist ou conclusão própria. Adicionar uma anotação não marca a atividade como concluída nem aumenta sua taxa de conclusão.
- O recurso deve funcionar offline e preservar seus registros após arquivamento, seguindo as regras de sincronização do app.
- Textos podem ser editados e removidos explicitamente. A data original é mantida; a atualização é indicada no card. Rascunhos não são apagados após falha de gravação, e fechar o formulário com um texto não salvo pede confirmação de descarte.
- Cancelamentos com anotações ficam disponíveis como registros de consulta no histórico. Uma ocorrência cancelada é distinta de uma não concluída; a regra de cálculo dos relatórios ainda será definida.

## Outras definições futuras

- **Agenda inicial:** definir a apresentação conjunta de aulas, atividades do cotidiano e pendências antigas.
- **Relatórios:** detalhar em uma etapa posterior.
