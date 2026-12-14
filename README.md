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

Importação do portal da instituição, notas sem vínculo com uma disciplina, login Google, web, iOS e pagamentos não fazem parte desta entrega.

## Configuração local

1. Use Node.js 24 ou superior e instale as dependências com `npm install`.
2. Crie um projeto Supabase e aplique os arquivos em `supabase/migrations` em ordem de nome pelo SQL Editor. Em um projeto existente, aplique somente as migrations ainda não executadas. Esta versão requer também `202612120001_subject_notes.sql`, após as migrations anteriores, antes de sincronizar.
3. Copie `.env.example` para `.env` e configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. No Supabase Auth, habilite cadastro por e-mail, confirmação de e-mail e recuperação de senha. Adicione `meucronograma://auth/callback` à lista de URLs de redirecionamento.
5. Inicie com `npm run android` ou `npm start`.

Sem variáveis Supabase, o app continua disponível em modo visitante; login e sincronização ficam desabilitados. Nunca coloque uma chave `service_role` no app. Para envio de e-mails em produção, configure um provedor SMTP próprio no Supabase.

## Desenvolvimento e validação

- `npm run typecheck` verifica os tipos TypeScript.
- `npm test` executa os testes de datas, conflitos e integração dos repositórios/migrações com SQLite real via `node:sqlite`. Esses testes não equivalem a testes em aparelho Android ou no Supabase real.
- Os testes de sincronização usam SQLite local real e um transporte Supabase simulado. Eles verificam ordem de envio, tipos, IDs e conflitos; não executam as migrations PostgreSQL ou as políticas RLS.
- O banco local usa migrações versionadas por `PRAGMA user_version`; a versão 5 adiciona páginas de anotações por disciplina, preservando atividades, recorrências, cards de andamento e a fila anterior. A migração local ocorre automaticamente ao abrir o app atualizado.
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
- O editor salva texto simples com quebras de linha e espaços preservados. **Salvar anotação** grava e retorna ao caderno; voltar com alterações não salvas pede confirmação de descarte. Uma falha de gravação mantém o rascunho na tela.
- Anotações de aula pertencem à disciplina, independentemente de atividades e ocorrências. Arquivar a disciplina preserva seu caderno, que continua acessível pela lista de arquivadas.
- A exclusão de uma página é lógica e sincronizada. Ao sair da conta após sincronizar, as páginas também são retiradas do cache local daquela conta.
- O antigo protótipo de editor com blocos de exemplo foi substituído pela rota com persistência real. Nenhum conteúdo de demonstração é inserido automaticamente no caderno.
