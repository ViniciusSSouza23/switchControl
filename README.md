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

## Docker Compose

```sh
docker compose up --build
```

O dashboard e a API usam as portas locais da tabela. O volume `flags-data` preserva o SQLite entre execuções.

## Validação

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
