# Regras para agentes e colaboradores

## Produto

- Use português nas telas e na comunicação, salvo pedido diferente.
- Priorize o MVP offline-first. Não torne cadastro, agenda ou atividades dependentes de conta ou internet.
- Trate `PLANO.md` como registro das decisões atuais, não como impedimento a novas ideias do usuário. Atualize-o quando uma decisão mudar.
- Siga o Figma como referência visual e preserve os ajustes aprovados pelo usuário.
- Preserve a ideia e a estrutura visual das telas atuais. Antes de implementar mudanças maiores de layout, apresente a proposta e peça confirmação ao usuário. Controles necessários às funcionalidades aprovadas podem seguir o padrão existente.
- Não insira dados de demonstração automaticamente. A carga de exemplo deve continuar explícita e restrita ao desenvolvimento.

## Código e dados

- Use SQLite e os repositórios em `src/data` para operações locais; evite consultas SQL diretamente nas telas.
- Mantenha o fluxo de sincronização compatível com a fila local e com o modo visitante.
- Alterações no schema local precisam de uma nova migração versionada. Alterações do schema Supabase precisam de um novo arquivo de migration; não reescreva uma migration que possa já ter sido aplicada.
- Nunca coloque segredos de servidor ou a chave `service_role` no aplicativo.
- Trate segurança e privacidade como requisitos de produção. Conceda apenas os acessos necessários, valide autorização por proprietário no servidor e teste o isolamento entre contas quando mudar permissões ou políticas.
- Reaproveite componentes compartilhados e tokens/paleta já existentes antes de criar variações locais.
- Evite adicionar dependências sem necessidade clara.

## Verificação e comunicação

- Para mudanças em TypeScript, rode `npm run typecheck` quando o ambiente permitir. Rode `npm test` quando a mudança afetar regras cobertas ou quando o usuário pedir testes/verificação.
- Diferencie claramente validação por código, export do bundle e teste em aparelho. Não diga que o celular foi verificado sem executar no aparelho.
- Antes de finalizar, informe o que mudou, o que foi verificado e qualquer bloqueio relevante.
- Preserve dados do usuário; não apague ou resete banco, conta ou registros sem instrução explícita.
