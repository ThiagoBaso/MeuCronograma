# MeuCronograma

![MeuCronograma no Android com a agenda de aulas no tema claro e uma anotação de Banco de Dados no tema escuro](docs/imagens/capa.png)

Na sexta-feira, a aula começa na sala 401 B. Depois do intervalo, a turma muda para a 521. O **MeuCronograma** mostra essa troca na agenda do dia e abre o caderno da disciplina com um toque na aula.

Desenvolvi o aplicativo em **React Native e TypeScript** para reunir horários, tarefas e anotações no Android. É possível usar esses recursos em modo visitante, mesmo sem internet. Quem prefere trabalhar em mais de um aparelho pode criar uma conta e ativar a sincronização.

[Ver as telas](#por-dentro-do-app) · [Explorar o código](#decisões-de-engenharia) · [Executar localmente](#como-executar) · [Guia técnico](docs/guia-tecnico.md)

## Por dentro do app

| Agenda do dia | Disciplinas | Caderno |
| :---: | :---: | :---: |
| [![Agenda de terça com quatro aulas e atividades do dia](docs/imagens/agenda-clara.png)](docs/imagens/agenda-clara.png) | [![Lista de disciplinas com professores, dias e horários](docs/imagens/disciplinas-claras.png)](docs/imagens/disciplinas-claras.png) | [![Caderno de Banco de Dados com busca, filtro e três páginas](docs/imagens/caderno-claro.png)](docs/imagens/caderno-claro.png) |

A grade de exemplo tem **sete disciplinas e 20 períodos semanais**. As duas matérias a distância ficam disponíveis na lista de disciplinas, com caderno próprio e sem ocupar horários na agenda. Na tela de cadastro, um mesmo período pode ser associado a vários dias da semana.

| Atividades | Editor de anotações | Horários |
| :---: | :---: | :---: |
| [![Atividades pendentes com prazo e disciplina no tema escuro](docs/imagens/atividades.png)](docs/imagens/atividades.png) | [![Resumo de relacionamentos entre tabelas com exemplo de consulta SQL](docs/imagens/anotacao.png)](docs/imagens/anotacao.png) | [![Horários de Banco de Dados com seleção de terça e quarta](docs/imagens/horarios.png)](docs/imagens/horarios.png) |

- **Atividades recorrentes.** Uma rotina ocupa um cartão com a quantidade de atrasos. É possível concluir uma ocorrência, editar só aquela data ou mudar as próximas, mantendo o histórico.
- **Anotações por disciplina.** O editor reúne texto, tabelas, código, imagens e arquivos. Subpáginas, etiquetas e referências conectam os assuntos. Uma nota pode ser compartilhada em PDF para leitura ou como pacote editável com anexos.
- **Uso cotidiano.** Atividades podem ficar sem disciplina e sem prazo. As cores e os temas personalizados ajudam a distinguir compromissos pessoais e acadêmicos.

As capturas foram feitas em um Motorola moto g86 5G. As atividades e as notas são exemplos fictícios. [Galeria completa em alta resolução](docs/imagens/README.md)

## Decisões de engenharia

| Problema | Solução no projeto |
| --- | --- |
| Continuar editando sem internet | O app grava no SQLite e mantém uma fila local de alterações. Com uma conta conectada, a sincronização envia os registros ao Supabase e busca atualizações em páginas. [Sincronização](src/data/sync.ts) |
| Consultar uma rotina distante sem preencher o banco com um ano de tarefas | A agenda calcula as datas previstas por período. Ao editar uma data futura, o app grava a ocorrência individual e preserva a regra da série. [Recorrência](src/data/recurringTasks.ts) |
| Recuperar uma edição interrompida | O editor solicita uma cópia local a cada alteração. Se a gravação principal ficar pendente, o app recupera o rascunho em outra página e preserva a versão anterior. [Salvamento automático](src/features/useSubjectNoteAutosave.ts) |
| Restaurar uma cópia com anexos | O app confere o manifesto e os arquivos do ZIP antes de importar. A restauração usa novos identificadores e registra o pacote para evitar duplicação. [Backup e restauração](src/data/backups.ts) |

**Tecnologias** · React Native, Expo Router, TypeScript, SQLite, BlockNote, Supabase (PostgreSQL, Auth e Storage) e Jest.

## Como executar

Use Node.js 24 ou superior. Na raiz do projeto, com o SDK Android disponível e um aparelho ou emulador conectado, execute:

```sh
npm ci
npm run android
```

Para explorar a prévia web em modo visitante, use `npm run web`. Para configurar login, sincronização ou gerar o APK independente, consulte o [guia técnico](docs/guia-tecnico.md).

## Qualidade e estágio do projeto

O projeto está em testes no Android. A suíte automatizada cobre a interface, as regras de recorrência, os repositórios e as migrações com SQLite real. Os testes de sincronização usam um serviço remoto simulado.

```sh
npm run typecheck
npm test
```

Os testes no aparelho incluíram edição offline, reabertura de notas após encerramento do processo, importação de anexos e restauração de backup. O [relatório de validação](VALIDACAO_INTEGRADA.md) registra os cenários exercitados e as pendências.
