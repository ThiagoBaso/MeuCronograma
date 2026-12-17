# MeuCronograma

Aplicativo de organização pessoal e acadêmica feito com Expo e React Native. O MVP funciona offline no Android e sincroniza com Supabase quando a pessoa entra numa conta e há conexão. As decisões de produto e próximas etapas estão em `PLANO.md`.

## Fluxos do MVP

- Disciplinas dos tipos Matéria (professor e horários de aula) e Cotidiano (nome e cor).
- Cada disciplina abre seu caderno, com nome e edição no topo, busca e lista de páginas de anotações. As aulas da Home abrem a mesma página.
- Anotações de aula com título e texto, criação, edição e exclusão, salvas localmente e incluídas na sincronização.
- Arquivamento e restauração de disciplinas, preservando atividades e seus vínculos. Aulas de disciplinas arquivadas saem da agenda ativa; atividades pendentes continuam visíveis.
- Agenda diária com navegação entre datas.
- Cadastro, edição, conclusão, reabertura, exclusão e filtro de atividades, com disciplina e data opcionais. Horário opcional quando houver data.
- Atividades sem disciplina aparecem com o rótulo "Sem disciplina"; atividades sem data ficam depois das datadas na lista de atividades e não entram na agenda de um dia específico.
- Repetição diária, por dias da semana ou mensal, com término opcional. Meses menores usam o último dia disponível sem perder o dia original da rotina.
- Cada ocorrência tem conclusão e data de conclusão próprias. É possível manter atrasadas pendentes ou marcá-las como não concluídas ao terminar o dia.
- Edição de somente uma ocorrência ou desta e das próximas, cancelamento individual e encerramento das próximas repetições, preservando o histórico anterior.
- O botão "Ver histórico" mostra conclusões e ocorrências não concluídas. Dentro de uma recorrência, "Ver histórico da rotina" reúne as ocorrências anteriores e a atual.
- Cards de anotações livres no andamento da atividade, com data/hora, edição e remoção. Nas recorrentes, os textos pertencem à ocorrência e podem ser consultados juntos no histórico da rotina.
- Uso como visitante sem conexão; os dados permanecem no aparelho.
- Conta por e-mail e senha, confirmação por e-mail, recuperação de senha e sincronização automática.
- Ao entrar numa conta, os dados do visitante são preservados junto aos dados já existentes. A sincronização escolhe a edição com `updated_at` mais recente; a nuvem vence empates.

Importação do portal da instituição, notas sem vínculo com uma disciplina, login Google, iOS e pagamentos não fazem parte desta entrega. A web tem uma prévia para desenvolvimento em modo visitante, com as limitações descritas abaixo.

## Configuração local

1. Use Node.js 24 ou superior e instale as dependências com `npm install`.
2. Em um projeto novo, aplique os arquivos em `supabase/migrations` em ordem de nome. Mantenha a API de Dados e o RLS habilitados, com a concessão automática de acesso a novas tabelas desativada. Aplique somente as migrations pendentes, até `202612170002_restrict_auto_rls_trigger.sql`. As permissões de sincronização cobrem leitura, inserção e atualização para contas autenticadas, sujeitas a RLS. As funções dos gatilhos não precisam de acesso pela API. O projeto MeuCronograma recebeu as migrations via MCP, que registra versões pelo horário da execução. Compare os nomes ao consultar o histórico remoto e reconcilie as versões antes de trocar para `supabase db push`.
3. Copie `.env.example` para `.env` e configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. No Supabase Auth, mantenha a confirmação de e-mail ativa. Em **Authentication → URL Configuration → Redirect URLs**, adicione `meucronograma://auth/callback` e `meucronograma://auth/callback?type=recovery`. Teste confirmação e recuperação num build Android do app, em que o esquema `meucronograma` está registrado.
5. Inicie com `npm run android` ou `npm start`.

Sem variáveis Supabase, o app continua disponível em modo visitante; login e sincronização ficam desabilitados. Nunca coloque uma chave `service_role` no app. Para envio de e-mails em produção, configure um provedor SMTP próprio no Supabase.

## APK Android independente

Execute `npm run android:apk` com o SDK Android e Java 17 disponíveis. O comando gera `dist/android/MeuCronograma-1.0.0-arm64.apk` e seu SHA-256, para celulares Android ARM64. O APK usa o identificador `com.meucronograma.app`, inclui o bundle nativo e o editor DOM e abre sem Metro ou computador. O uso como visitante continua disponível offline.

A assinatura local é criada em `.android-signing/`, excluída do Git e protegida para o usuário atual no Windows. Guarde uma cópia privada dessa pasta, incluindo a chave e as credenciais, para instalar atualizações sem remover o app e seus dados. A configuração de publicação na Play Store será definida antes do lançamento comercial.

O script gera o diretório `android/`, também excluído do Git, e usa `.expo/` para o cache de compilação. Aplica correções locais de caminhos do Windows ao prebuild e ao CMake. O backup automático do Android fica desativado e a seleção de anexos usa as permissões concedidas pelo seletor de arquivos. O backup completo do próprio app segue disponível em Configurações.

No moto g86 5G, foram verificados primeira abertura em modo avião com Wi-Fi desligado, editor com texto e imagem, importação/abertura de PDF, criação/conclusão de atividade e reabertura de nota com anexos após encerrar o processo. A remoção das fontes de teste em Downloads preservou as cópias internas. TypeScript e 116 testes passaram. Esse APK possui armazenamento próprio em relação ao Expo Go e ao MeuCronograma Teste.

## Prévia no navegador

- Execute `npm run web` e abra a URL local indicada pelo Expo. Se o servidor já estava aberto antes da criação de `metro.config.js`, encerre-o e reinicie; se necessário, use `npm run web -- --clear`.
- O Metro está configurado para carregar o WebAssembly do SQLite e enviar os cabeçalhos `Cross-Origin-Embedder-Policy: credentialless` e `Cross-Origin-Opener-Policy: same-origin`, exigidos pelo worker do banco. Use `localhost` no desenvolvimento ou HTTPS na hospedagem. Uma hospedagem do export precisa fornecer os mesmos cabeçalhos; eles não ficam embutidos nos arquivos HTML.
- Foi verificada a abertura no Chrome, o cadastro de uma disciplina, sua persistência após recarregar e a navegação ao caderno, com perfil temporário isolado. O salvamento automático das páginas também foi verificado: manutenção do foco, URL com o ID salvo, recarregamento e preservação da última edição ao voltar e reabrir. `npx expo export --platform web` também foi validado. Isso não cobre todos os fluxos web nem outros navegadores.
- Os dados pertencem ao armazenamento daquele navegador e daquela origem (incluindo a porta), separados do banco Android. Limpar os dados do site ou usar uma sessão anônima pode removê-los.
- A prévia ainda precisa de adaptação das confirmações e mensagens com `Alert.alert`, que não tem implementação na web. Ações como arquivar, excluir ou confirmar descarte ainda não têm o mesmo comportamento do Android.
- A prévia web fica em modo visitante mesmo com as variáveis Supabase configuradas. O login web ainda precisa de armazenamento de sessão e URLs de autenticação próprios.
- Não há service worker/PWA configurado. Salvar dados localmente no navegador não garante abrir ou recarregar o site sem acesso ao servidor; o funcionamento offline completo continua tendo Android como alvo inicial.

## Desenvolvimento e validação

- `npm run typecheck` verifica os tipos TypeScript.
- `npm test` executa os testes de datas, conflitos e integração dos repositórios/migrações com SQLite real via `node:sqlite`. Esses testes não equivalem a testes em aparelho Android ou no Supabase real.
- Os testes de sincronização usam SQLite local real e um transporte Supabase simulado. Eles verificam ordem de envio, tipos, IDs e conflitos; não executam as migrations PostgreSQL ou as políticas RLS.
- O banco local usa migrações versionadas por `PRAGMA user_version`; a versão 5 adiciona páginas de anotações por disciplina, a versão 6 acrescenta o documento do editor de blocos, a versão 7 permite subpáginas, a versão 8 adiciona favoritos, a versão 9 cria o histórico de versões e a versão 10 registra anexos locais. As migrações locais preservam notas e fila de sincronização e ocorrem automaticamente ao abrir o app atualizado.
- Há testes da interface de anotações com renderização simulada de React Native, incluindo preservação de rascunhos após falha e remoção recebida da nuvem. Ainda é necessário conferir o comportamento e o layout no aparelho.
- Registros de demonstração não são inseridos automaticamente. Em desenvolvimento e modo visitante, use Configurações → Carregar dados de exemplo.

## Comportamento da recorrência

- `task_series` guarda a regra e suas versões por período; `tasks` guarda os dados de cada ocorrência. IDs derivados da rotina e da data evitam duplicatas quando dois aparelhos geram as mesmas ocorrências.
- O app prepara uma prévia de aproximadamente um mês e materializa datas adicionais ao navegar na agenda. O histórico é recuperado desde o início da rotina, inclusive após um período offline.
- Os estados são calculados pelas datas locais do aparelho: uma ocorrência com encerramento automático fica não concluída quando seu dia termina. O app atualiza a apresentação ao abrir, retomar, trocar de aba ou passar da meia-noite. Não depende de execução em segundo plano nem de internet.
- Concluir depois do prazo mantém a data prevista e registra a data/hora efetiva. Conclusões antigas migradas não recebem uma data de conclusão inventada.
- "Esta e as próximas" está disponível para ocorrências de hoje ou futuras ainda não concluídas. Preserva ocorrências anteriores, conclusões e outras exceções editadas individualmente; a ocorrência selecionada recebe a alteração. Editar uma ocorrência passada usa "Somente esta".
- Arquivar preserva pendências anteriores e do próprio dia e suspende ocorrências posteriores. Restaurar retoma a partir do dia da restauração, sem gerar ocorrências dos dias inteiros arquivados. Conclusões e edições individuais explícitas continuam preservadas.
- Registros gerados automaticamente não substituem conclusões ou edições explícitas recebidas da nuvem. Entre alterações explícitas continua valendo a política de última edição.

## Anotações de andamento

- Salve uma atividade e abra seus detalhes. Título e descrição ficam visíveis; disciplina, data, horário, repetição e tema ficam na barra **Configurações**, inicialmente recolhida durante a edição. Os cards de andamento aparecem logo abaixo e o botão de salvar alterações fica no rodapé.
- Na seção **Andamento**, toque em **Adicionar**, escreva e use **Adicionar anotação**. O editor só ocupa espaço enquanto está em uso. O card é salvo independentemente das demais alterações do formulário.
- As anotações mantêm a data/hora original de criação; atualizações exibem também a data/hora da última alteração. Os cards mais recentes aparecem primeiro e preservam quebras de linha.
- Nas recorrentes, cada anotação pertence a uma ocorrência. **Ver histórico da rotina** reúne os registros de todas as ocorrências, identificando atividade, data e eventuais cancelamentos.
- Uma anotação não conclui a atividade nem altera sua data de conclusão. Ocorrências anotadas são preservadas como registros explícitos quando regras ou arquivamentos retiram outras ocorrências automáticas da agenda.
- Cancelar uma atividade com anotações retira-a das pendências, mas mantém uma entrada de consulta no histórico. Ela aparece como cancelada, sem controles de conclusão ou edição. As anotações dessa entrada ficam disponíveis para leitura.
- Ao converter uma atividade pontual em recorrente, as anotações acompanham apenas a primeira ocorrência, mantendo IDs e datas de criação; não são copiadas para cada repetição.
- A remoção de uma anotação é sincronizada como exclusão lógica. Arquivar uma disciplina não apaga os textos. Ao sair de uma conta já sincronizada, as anotações também são retiradas do cache local daquela conta.
- Tudo funciona em modo visitante/offline. Ao entrar numa conta, atividades são enviadas antes das anotações para preservar seus vínculos. Edições da mesma anotação seguem a política de última edição; notas criadas separadamente em aparelhos diferentes são preservadas como cards distintos.

## Caderno da disciplina

- Toque em uma disciplina na lista ou em uma aula da Home para abrir seu caderno. O botão **Editar** no topo abre o formulário de nome, tipo, tema, professor, horários e arquivamento/restauração.
- Use **Nova anotação** para criar uma página com título e conteúdo. A busca da disciplina encontra títulos e trechos do texto, sem diferenciar acentos ou letras maiúsculas.
- Na aba **Disciplinas**, use **Anotações** para pesquisar em todos os cadernos por título, conteúdo ou nome da disciplina, inclusive subpáginas e disciplinas arquivadas. O filtro **Favoritas** combina a busca com as páginas marcadas pela estrela no cabeçalho do editor. Tudo funciona localmente. Favoritar uma página nova a salva primeiro, usando **Sem título** caso esteja vazia.
- Use **+ Subpágina** dentro de uma nota para criar uma página filha na mesma disciplina. O caminho acima do título permite abrir as páginas anteriores e voltar ao caderno. As páginas filhas aparecem abaixo desse caminho. Criar uma filha salva a principal primeiro, mesmo que ainda esteja sem título.
- O caderno lista páginas principais. Ao pesquisar, os resultados incluem subpáginas e exibem seu caminho. Excluir uma página principal preserva as filhas e permite acessá-las pela raiz do caderno.
- Use **Vincular página** (↗) na barra do editor, pesquise pelo título ou pela disciplina e escolha a nota. O link é inserido no cursor ou na seleção atual e abre localmente a página correspondente. Seu endereço continua válido após renomear a nota, e o texto do link pode ser editado. Um destino excluído exibe um aviso.
- Os vínculos entre páginas são restritos à conta atual. Links podem apontar para outra disciplina. A hierarquia de subpáginas pertence à disciplina em que foi criada.
- O **Sumário** aparece quando há títulos no conteúdo. Abra a seção recolhível e toque em um item para ir até o título; a lista acompanha os níveis e as edições dos blocos.
- **Referências a esta página** lista as outras notas que contêm links para a página aberta, inclusive em outras disciplinas. A seção aparece somente quando existem referências, começa recolhida e permite abrir a nota de origem. Notas excluídas não aparecem; os nomes exibidos refletem as edições atuais.
- Busca geral, filtro de favoritas, estrela persistida após recarregar, navegação pelo sumário e referências abrindo a origem foram verificados no Chrome com perfil temporário isolado. Os bundles web e Android foram exportados. Após a entrega da recuperação de notas, o usuário confirmou que validou as alterações recentes no celular e que está tudo funcionando. A sincronização com o Supabase real continua pendente.
- O cabeçalho do editor mostra o nome da disciplina. Digite `/` no conteúdo ou use **+** para inserir títulos, listas, checklist, seção recolhível, citação, destaque, divisória e código. Selecione texto para formatar ou adicionar um link.
- Use **Ações do bloco** para transformar, duplicar, mover ou excluir o bloco onde está o cursor. No navegador, também é possível arrastar um bloco pelo controle ao lado dele. Use as setas na barra do editor para desfazer e refazer alterações.
- O editor salva automaticamente no SQLite após uma pausa de 700 ms na digitação, ao voltar e ao enviar o app para segundo plano, sem botão fixo no rodapé e sem depender de internet. O salvamento é silencioso, sem mensagens de progresso ou sucesso no documento; a sincronização ocorre separadamente.
- Depois do último bloco, o editor reserva aproximadamente metade da área visível para permitir rolar e escrever com a última linha perto do centro da tela. O espaço acompanha o tamanho da área de escrita e o teclado, incluindo a parte encoberta quando o Android mantém a altura original da WebView. É somente espaçamento visual, sem adicionar parágrafos ou quebras ao documento. Conferido no Motorola com teclado aberto e no Chrome em duas alturas; no navegador, texto e quantidade de blocos também foram preservados após recarregar.
- Título e texto continuam editáveis durante a gravação. Alterações feitas enquanto uma gravação está em andamento são salvas em sequência na mesma página, sem criar cópias. Uma falha mantém o rascunho, exibe **Tentar salvar novamente** e impede sair até conseguir salvar.
- Uma página nova vazia não cria registro. Escrever apenas o conteúdo salva a página como **Sem título**. Após o primeiro salvamento, a URL passa a usar o ID da anotação sem remontar o editor, para permitir recarregar a mesma página no navegador.
- As notas antigas abrem como parágrafos de texto literal e recebem o documento em blocos na primeira edição. Título, endereço, espaçamento, quebra de linha e vínculo com a disciplina são preservados.
- O documento estruturado e o texto usado na busca e na prévia são gravados juntos. A sincronização usa a página inteira e segue a regra da edição mais recente. Fechar ou recarregar o navegador com uma gravação pendente usa o aviso nativo do navegador.
- Anotações de aula pertencem à disciplina, independentemente de atividades e ocorrências. Arquivar a disciplina preserva seu caderno, que continua acessível pela lista de arquivadas.
- Excluir uma página a move para a **Lixeira de anotações**, acessível pelo ícone de lixeira no cabeçalho de **Disciplinas → Anotações**. A exclusão é lógica e sincronizada, sem expiração ou exclusão definitiva nesta entrega. **Restaurar** reabre a mesma página, preservando seu endereço, conteúdo, favorito e histórico, inclusive em disciplinas arquivadas. As subpáginas permanecem acessíveis durante a exclusão da principal e voltam à hierarquia anterior quando ela é restaurada; uma principal ainda excluída ou ausente mantém a filha acessível pela raiz. Páginas já excluídas logicamente antes desta atualização também aparecem na lixeira.
- No editor, o ícone de **histórico** abre a lista de versões, com data, título e motivo. Selecione uma para visualizar os blocos em modo de leitura. **Restaurar esta versão** pede confirmação e troca apenas título/conteúdo, preservando identidade, criação, hierarquia e favorito. O conteúdo substituído fica guardado, permitindo desfazer a restauração pelo próprio histórico. Uma alteração posterior à abertura do histórico impede a restauração até reabri-lo, para não sobrescrever uma edição recente.
- O primeiro salvamento de uma nota nova cria sua versão inicial. Ao editar, versões automáticas preservam estados anteriores em intervalos de pelo menos cinco minutos; **Guardar versão atual** permite um registro manual. Conteúdos iguais ao último registro não criam cópias. Exclusão, restauração e substituição por uma edição da nuvem preservam o estado anterior independentemente do intervalo. As versões são imutáveis e entram na fila local, depois da página correspondente. Notas antigas começam a ter versões na primeira edição ou registro manual após a atualização; não é possível reconstruir edições anteriores.
- Lixeira e histórico funcionam sem conta ou internet. Ao sair da conta após sincronizar, páginas e versões são retiradas do cache local daquela conta e podem ser recuperadas da nuvem ao entrar novamente. A saída fica protegida quando há anexos que ainda existem apenas no aparelho, conforme descrito abaixo. Os fluxos passaram em testes com SQLite real e transporte remoto simulado; a migration, as políticas de acesso e a imutabilidade no PostgreSQL ainda precisam ser validadas em um Supabase real.
- A criação manual, a visualização sem edição, a restauração seguida de recarregamento, a recuperação do conteúdo substituído e a exclusão/restauração pela lixeira foram conferidas no Chrome com perfil temporário isolado e largura de 390 px. Os testes de interface verificam também falhas de restauração e a preservação do rascunho. A validação das alterações recentes no celular foi confirmada pelo usuário; o agente não executou esses fluxos no Android nesta entrega.
- O navegador renderiza o editor diretamente. A exportação Android inclui JavaScript e estilos do editor para uso local pela WebView do Expo. A instalação aplica um patch do SDK 58.1.0 que aguarda o editor sinalizar que está pronto antes de enviar atualizações à WebView. Ele pode ser retirado quando a correção chegar ao SDK. O fluxo de edição foi conferido no Expo Go em um moto g86 5G via USB. A abertura em modo avião com um aplicativo instalado continua pendente.

## Imagens e arquivos nas anotações

- Use **+ Bloco** ou `/` e escolha **Imagem** ou **Arquivo**. O menu **Ações do bloco** também oferece **Inserir imagem** e **Anexar arquivo**. Imagens JPG, PNG, WebP, GIF e AVIF aparecem no conteúdo; PDFs e outros formatos aparecem em um bloco com nome e tamanho. Limites iniciais: **10 MB por imagem** e **25 MB por arquivo**.
- O seletor importa uma cópia, sem depender do arquivo original depois disso. No Android ela fica em `Paths.document/note-attachments`; na web, os bytes ficam em um banco IndexedDB separado. A migração SQLite 10 cria `local_note_attachments` com metadados, proprietário e vínculo com a nota. O documento guarda apenas um ID estável e os dados de apresentação, sem caminhos do aparelho ou arquivos em base64.
- Na web, **Baixar** entrega o arquivo local; no Android, **Abrir** usa o visualizador do sistema, quando houver um aplicativo compatível. A prévia da imagem é carregada quando o bloco se aproxima da área visível. Um arquivo ausente exibe um aviso no próprio bloco sem impedir a edição do restante da página.
- O **×** remove o bloco da anotação. A cópia local continua guardada para o histórico e a lixeira. Remover uma referência de anexo cria uma versão anterior imediatamente, sem aguardar cinco minutos, permitindo recuperar o bloco e seu arquivo pela restauração. A prévia do histórico também permite visualizar imagens e abrir anexos, sem editar os blocos.
- Cancelar o seletor não cria uma nota vazia. Uma seleção válida em uma página ainda vazia salva a página como **Sem título** antes da importação. Falhas de registro desfazem somente a nova cópia, preservando arquivos existentes e o texto da página. Não há limpeza automática de anexos nesta entrega.
- Os anexos pertencem ao proprietário local e acompanham os dados do visitante ao entrar numa conta, mantendo seus IDs. **O envio dos bytes ao Supabase Storage ainda não está implementado.** A sincronização atual das páginas preserva as referências; outro aparelho sem a cópia informa que o arquivo não está disponível. O status da conta distingue anotações sincronizadas de arquivos apenas locais. A saída da conta e a limpeza de seu cache são bloqueadas enquanto houver anexos sem backup externo confirmado. Após sincronizar os textos e confirmar o backup, a saída remove as cópias locais daquela conta; o arquivo externo deve ser preservado.
- Limpar os dados do site, desinstalar o app ou apagar seus dados pode remover essas cópias locais. Use o backup completo descrito abaixo. Clientes antigos não reconhecem os novos tipos de bloco: atualize os clientes em conjunto antes de compartilhar notas com anexos pela sincronização.
- Foram adicionados `expo-document-picker` e uma dependência direta de `expo-file-system`, que já era usada pelo Expo. No Android, a importação lê a URI autorizada pelo seletor e a copia para o diretório do app; o cache compartilhado do seletor do Expo Go não pertence ao diretório da experiência. O caminho com permissão foi validado no aparelho.
- Verificado com TypeScript e **101 testes**, incluindo migração interrompida, isolamento por proprietário, preservação pelo histórico/lixeira, transferência do visitante, proteção da saída e falhas de importação. No Chrome isolado a 390 px: imagem, PDF, `/arquivo`, recarregamento, download sem rede com bytes iguais ao original, remoção/restauração pelo histórico e cancelamento. No **moto g86 5G via ADB**: seleção, cópia e exibição da imagem, abertura do PDF no visualizador do sistema e reabertura da nota após remover as fontes de teste de Downloads. iOS e abertura de um aplicativo instalado em modo avião ainda não foram verificados.

## Backup e restauração

- Abra **Configurações → Backup e restauração**, use **Criar backup completo** e depois **Salvar arquivo de backup**. O ZIP inclui os dados locais do perfil: disciplinas, horários, pausas, rotinas, atividades, andamento, páginas/subpáginas, favoritos, lixeira, histórico e anexos. Funciona sem conta ou internet. Senhas, sessão, fila e caminhos locais não são exportados.
- No Android, escolha uma pasta: o app verifica tamanho e SHA-256 do arquivo salvo. Na web e no iOS, confirme explicitamente depois de salvar e conferir o arquivo fora do aplicativo. Essa confirmação protege os anexos ao sair da conta; arquivos adicionados depois ainda exigem um novo backup.
- Para recuperar, use **Escolher backup para restaurar**, confira o resumo e toque em **Adicionar dados deste backup**. São criadas cópias com novos IDs, preservando os dados existentes e os vínculos internos. O mesmo backup não é adicionado novamente no mesmo perfil e aparelho. Não há substituição dos registros atuais nem deduplicação entre aparelhos.
- O formato v1 confere SHA-256 dos metadados e dos arquivos antes de importar, rejeita anexos ausentes/corrompidos e caminhos inválidos. A restauração transacional desfaz registros e novas cópias se falhar. Limites: 512 MB por ZIP, 5.000 anexos, 100.000 registros e 32 MB de metadados. O ZIP não é criptografado; guarde-o em local seguro.
- As migrações SQLite 11 e 12 acrescentam o controle das restaurações, o índice da fila e a confirmação de backup dos anexos. Não alteram o schema Supabase. O envio binário ao Storage continua pendente.
- Verificado com TypeScript e **115 testes**, incluindo ZIP real, falhas, cancelamento, isolamento, migrações e restauração com referências/recorrências. No Chrome isolado: exportação e restauração offline com imagem idêntica, persistência após recarregar, reimportação sem duplicação e rejeição de corrupção. No Motorola via ADB: salvamento, verificação e inspeção do backup real em **Downloads/MeuCronogramaBackups**. A restauração no celular e o iOS ainda não foram testados.

## Sincronização em páginas

A fila local é lida em lotes de 100, mantendo a ordem entre tabelas e a proteção de alterações feitas durante o envio. As consultas remotas usam páginas de até 100 registros, ordenadas por ID e continuadas pelo último ID recebido. Continuam até uma página vazia, para respeitar também servidores com limite menor. Não usam `OFFSET` nem carregam a tabela inteira na memória de uma vez. Incluem versões e exclusões lógicas.

Cada sincronização ainda percorre todas as páginas; não há marcador incremental persistente. Falhas entre páginas permitem repetir a operação sem duplicar dados. Os testes usam SQLite real e transporte remoto simulado, incluindo mais de 1.000 registros, limite remoto menor, interrupção e edição durante envio. No Supabase real, foram verificados a recusa de acesso sem login pela API, o isolamento entre duas identidades e as regras de atualização no Postgres. Cadastro, recuperação por e-mail e sincronização entre dois clientes ainda precisam ser validados de ponta a ponta.
