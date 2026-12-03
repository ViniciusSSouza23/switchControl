# Switch Control

POC local para mudar a disponibilidade de funcionalidades em aplicações Vue e Nuxt de maneira independente do deploy do código. O dashboard grava configurações por projeto e ambiente. O SDK avalia as flags na API e atualiza a aplicação consumidora no intervalo configurado.

## Executar localmente

Use Node.js 22.16 a 24 e pnpm 10.11.0. O Prisma pode baixar binários oficiais durante a primeira configuração.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm db:setup
pnpm dev
```

O seed cria os projetos de demonstração quando o catálogo está vazio e preserva os projetos existentes. A configuração padrão dispensa um arquivo de ambiente. Use `.env.example` como modelo para personalizações. O comando `pnpm db:setup` gera o Prisma Client, aplica as migrations e inicializa o banco de demonstração. Os testes de integração e E2E usam bancos próprios.

| Serviço | Endereço |
| --- | --- |
| Dashboard | [localhost:3000](http://localhost:3000) |
| OpenAPI | [localhost:4100/docs](http://localhost:4100/docs) |
| Prontidão SQLite | [localhost:4100/ready](http://localhost:4100/ready) |

Contas de demonstração: `admin`, `lead`, `dev`, `qa` e `viewer`. A senha inicial é `demo-flags` para todas. O seed cria seis projetos fictícios e os ambientes ST1–ST3, UAT1–UAT4 e PROD.

Os perfis são `ADMIN`, `TECH_LEAD`, `DEVELOPER`, `QA` e `VIEWER`. Developer e Tech Lead gerenciam projetos, ambientes e flags; Tech Lead também consulta auditoria. QA altera somente a ativação; Viewer consulta. Admin gerencia todos os recursos e as contas. Veja a [matriz completa e os contratos RBAC](docs/architecture.md#autorização-rbac). A migração preserva contas e escopos e exige novo login. Contas de demonstração são criadas apenas quando o catálogo de usuários está vazio.

## Docker Compose

```sh
docker compose up --build
```

O dashboard e a API usam as portas locais da tabela. O volume `flags-data` preserva o SQLite entre execuções.

## Validação

### Neon PostgreSQL

O `neon.ts` declara somente PostgreSQL. Após autenticar com `neon login`, execute
`neon deploy` na raiz para obter `DATABASE_URL` e `DATABASE_URL_UNPOOLED` em
`.env.local` (ou `.env`, se já existir). Esses arquivos são ignorados pelo Git.
Variáveis já definidas no processo têm prioridade sobre os arquivos locais.

```sh
npm run db:setup
npm run build
npm run test:neon
```

O setup escolhe as migrations PostgreSQL quando `DATABASE_URL` começa com
`postgresql://` ou `postgres://`, usa a conexão direta nas migrations e o pooling
na API. O schema PostgreSQL e seu client são gerados a partir dos mesmos modelos
do SQLite; as migrations PostgreSQL ficam em `apps/api/prisma/postgresql/migrations`.
O build gera os dois clients sem acessar o banco.
As transações de leitura e escrita têm limite padrão de 30 segundos, ajustável com
`DATABASE_TRANSACTION_TIMEOUT_MS`, para comportar as operações com um banco remoto.

`test:neon` inicia API e dashboard compilados, verifica a versão do PostgreSQL,
faz login pelo proxy Nuxt, cria um projeto exclusivo, grava e avalia uma flag,
reinicia a API e verifica a persistência. Ao terminar, arquiva o projeto de teste.
O banco deve ter sido inicializado pelo setup. O teste usa `admin` e
`DEMO_PASSWORD` (padrão `demo-flags`); `FEATURE_CONTROL_ADMIN_USER` permite trocar
o login. Ele usa portas locais livres e encerra os servidores ao concluir.

Para executar a aplicação normalmente depois do build, use `pnpm dev`, ou inicie
a API com `pnpm --filter @feature-control/api start` e o dashboard com
`node apps/dashboard/.output/server/index.mjs` em outro terminal.

### Render

O `render.yaml` cria a API e o dashboard como Web Services Node gratuitos,
na região Oregon, próxima ao banco Neon em `aws-us-west-2`, e a Central de Pedidos
como site estático gratuito. Cada serviço compila o aplicativo e suas dependências.

1. Envie para o GitHub as alterações da integração Neon e o `render.yaml`.
2. No Render, escolha **New → Blueprint**, conecte o repositório
   `ViniciusSSouza23/switchControl`, selecione `main` e mantenha `render.yaml` como
   caminho do Blueprint. Confirme o plano **Free** nos dois serviços.
3. Preencha `DATABASE_URL` e `DATABASE_URL_UNPOOLED` com as conexões que estão em
   `.env.local`. Informe em `DEMO_PASSWORD` a senha inicial já usada no Neon
   (`demo-flags` no setup padrão). Essa variável não altera senhas de contas
   existentes. O Render gera `SESSION_SECRET` e preserva o valor entre reinícios.
4. Cadastre a Central e suas flags executando o [setup](apps/central-de-pedidos/README.md)
   com `FEATURE_CONTROL_API_URL` apontando para a API publicada. Informe em
   `VITE_FLAGS_CLIENT_KEY` do site estático a chave pública de **UAT3** desse projeto.
5. Quando o dashboard e a Central receberem suas URLs HTTPS, abra
   **switch-control-api → Environment** e adicione `CORS_ORIGINS` com as duas
   origens separadas por vírgula, sem barra final. Salve com redeploy. O Blueprint
   preserva essa variável nos próximos syncs. As referências `NUXT_API_URL` e
   `VITE_FLAGS_API_URL` apontam automaticamente para a URL pública da API.
6. Aguarde os três serviços ficarem disponíveis. Confira `/ready` na URL da API,
   abra `/login` na URL do dashboard e valide uma alteração de flag na Central.

Os comandos usados pelo Blueprint também podem ser configurados manualmente:

| Serviço | Build Command | Start Command | Health Check |
| --- | --- | --- | --- |
| API | `corepack enable && pnpm install --frozen-lockfile --prod=false && npm run build:api` | `npm run start:api` | `/ready` |
| Dashboard | `corepack enable && pnpm install --frozen-lockfile --prod=false && npm run build:dashboard` | `npm run start:dashboard` | `/login` |
| Central de Pedidos | `corepack enable && pnpm install --frozen-lockfile --prod=false && npm run build:central-de-pedidos` | Publicar `apps/central-de-pedidos/dist` | — |

Mantenha a raiz do repositório como Root Directory e use Node 22. Na API,
`API_HOST=0.0.0.0`, `API_PORT=10000`, `SECURE_COOKIE=true` e
`DATABASE_TRANSACTION_TIMEOUT_MS=30000`. No dashboard, `NITRO_HOST=0.0.0.0` e
`NITRO_PORT=10000`. Os demais valores e referências estão no `render.yaml`.
As variáveis `VITE_FLAGS_*` entram no build estático; alterá-las exige novo deploy
da Central. Use apenas a client key pública de avaliação nesse aplicativo.

A inicialização da API aplica as migrations e executa o seed idempotente antes de
abrir a porta. Os dados ficam no Neon quando as instâncias gratuitas suspendem ou
reiniciam. Abra a aplicação antes da demonstração para aguardar o início dos dois
serviços após períodos sem acesso.

### GitHub Actions e deploy automático

O workflow [CI](.github/workflows/ci.yml) executa em pushes na `main`, pull requests
para `main` e manualmente pela aba **Actions**. Ele instala Node 22 e pnpm 10.11.0,
aplica as migrations em SQLite isolado, compila todos os aplicativos e SDKs,
verifica lint e tipos e executa os testes unitários, de integração e de navegador.
O relatório e os traces do Playwright ficam disponíveis como artefatos por sete dias.

O `render.yaml` usa `autoDeployTrigger: checksPass` na API, no dashboard e na Central
de Pedidos. Assim, um push na `main` dispara o CI; o Render inicia os deploys quando
as checagens desse commit passam. O workflow usa somente permissão de leitura e
não precisa de secrets do Render ou do banco de produção. As variáveis de produção
continuam nos serviços do Render, e a API aplica as migrations PostgreSQL ao iniciar.
Um pull request executa as validações; o deploy ocorre depois do merge na `main`.

Para ativar essa configuração em uma instalação existente, sincronize o Blueprint
após enviar estes arquivos ao GitHub. Se os serviços foram criados individualmente,
configure **Settings → Auto-Deploy → After CI Checks Pass** nos três serviços e
confirme que estão conectados ao repositório GitHub e à branch `main`. Um serviço
criado apenas a partir da URL pública do repositório precisa dessa conexão com o
provedor Git para receber deploys automáticos. As próximas alterações na `main`
seguem esse fluxo sem disparo manual.

O resultado do CI confirma as validações; acompanhe a conclusão de cada deploy
na aba **Events** do serviço no Render. Não há execução contra o Neon de produção
no GitHub Actions.

### Testes locais

```sh
pnpm db:setup
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

Para usar Chromium ou Chrome instalado, defina `PLAYWRIGHT_EXECUTABLE_PATH` com o caminho do executável. O Playwright sobe o dashboard em 4300 e a API em 4410.

## Documentação

- [Instalação do SDK em uma aplicação Vue ou Nuxt existente](docs/instalacao-aplicacao-real.md)
- [Rollout progressivo de feature flags em um SPA](docs/rollout-progressivo-spa.md)
- [Central de Pedidos e integração com um aplicativo Vue](apps/central-de-pedidos/README.md)
- [Arquitetura e avaliação](docs/architecture.md)
- [Integração Vue 3 e micro-frontends](docs/vue.md)
- [Integração Nuxt 4 e SSR](docs/nuxt.md)
- [Roteiro de demonstração](docs/demo.md)
- [Limitações e evolução corporativa](docs/limitations.md)
