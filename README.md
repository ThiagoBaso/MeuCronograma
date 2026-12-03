# MeuCronograma

Aplicativo de rotina acadêmica feito com Expo e React Native. O MVP funciona offline no Android e sincroniza com Supabase quando a pessoa entra numa conta e há conexão.

## Fluxos do MVP

- Cadastro e edição de disciplinas, professor, cor e vários horários semanais.
- Agenda diária com navegação entre datas.
- Cadastro, edição, conclusão, reabertura, exclusão e filtro de atividades.
- Uso como visitante sem conexão; os dados permanecem no aparelho.
- Conta por e-mail e senha, confirmação por e-mail, recuperação de senha e sincronização automática.
- Ao entrar numa conta, os dados do visitante são preservados junto aos dados já existentes. A sincronização escolhe a edição com `updated_at` mais recente; a nuvem vence empates.

Notas, importação do portal da instituição, login Google, web, iOS e pagamentos não fazem parte do MVP.

## Configuração local

1. Instale as dependências com `npm install`.
2. Crie um projeto Supabase e aplique `supabase/migrations/202611300001_initial_schema.sql` pelo SQL Editor.
3. Copie `.env.example` para `.env` e configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. No Supabase Auth, habilite cadastro por e-mail, confirmação de e-mail e recuperação de senha. Adicione `meucronograma://auth/callback` à lista de URLs de redirecionamento.
5. Inicie com `npm run android` ou `npm start`.

Sem variáveis Supabase, o app continua disponível em modo visitante; login e sincronização ficam desabilitados. Nunca coloque uma chave `service_role` no app. Para envio de e-mails em produção, configure um provedor SMTP próprio no Supabase.

## Desenvolvimento e validação

- `npm run typecheck` verifica os tipos TypeScript.
- `npm test` executa os testes unitários de regras de data e resolução de conflitos.
- O banco local usa migrações versionadas por `PRAGMA user_version`. Registros de demonstração não são inseridos automaticamente.
