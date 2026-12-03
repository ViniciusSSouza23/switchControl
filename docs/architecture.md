# Arquitetura

## Implementação incremental

1. Definir contratos, schema SQLite, migrations, seed e avaliação.
2. Implementar SDK Core, plugin Vue e sincronização por polling.
3. Conectar dashboard, autenticação, projetos, flags, ambientes, comparação e auditoria.
4. Integrar rollback, segmentação, rollout, Kill Switch e Nuxt SSR.
5. Adicionar análise de manutenção e adapters experimentais.
6. Validar os fluxos com Vitest e Playwright, revisar execução local e Docker.

## Contratos

- Operações administrativas usam sessão autenticada e permissões RBAC granulares. Escopos explícitos de ambientes são preservados; a classe do ambiente não limita mais o perfil. Operações de avaliação usam uma chave pública com escopo de projeto e ambiente.
- `POST /api/v1/evaluate` recebe projeto, ambiente e contexto anônimo. Responde com revisão do projeto e mapa de valores JSON avaliados. Regras, justificativas e histórico ficam na API administrativa.
- Cada mudança de recurso operacional incrementa a revisão do projeto, registra a auditoria e, quando altera uma configuração, preserva o snapshot correspondente. Mudanças de contas também geram auditoria, sem projeto ou revisão. As escritas e seus registros pertencem à mesma transação SQLite ou PostgreSQL.
- O Core usa apenas contratos TypeScript e Fetch. Vue observa snapshots imutáveis e pode compartilhar um Core explicitamente entre host e remotes. Nuxt cria uma instância por aplicação/requisição e hidrata com os valores avaliados.
- A configuração por ambiente contém estado, valor ativo, valor de desligamento, Kill Switch, modo AND/OR, regras e percentual. Histórico e restauração operam por ambiente e mantêm as revisões anteriores.
- Os adapters experimentais registram eventos de integração simulados. A avaliação depende apenas de configuração persistida e contexto.

## Ordem de avaliação

1. Uma chave ausente é omitida do mapa. O SDK aplica o fallback definido pelo consumidor.
2. Uma flag arquivada retorna o valor padrão cadastrado. Uma flag sem configuração explícita para o ambiente também usa esse valor.
3. O Kill Switch ativo retorna o valor de desligamento definido naquele ambiente.
4. Uma flag desabilitada no ambiente também retorna seu valor de desligamento.
5. Segmentação compara os atributos presentes no contexto. Atributos ausentes não satisfazem a condição. AND exige todas as condições e OR exige ao menos uma. Se falhar, retorna o valor padrão cadastrado.
6. O rollout usa SHA-256 sobre a tupla chave, projeto, ambiente e ID anônimo. O bucket é estável no intervalo de 0 a 100. Percentual 0 sempre retorna o valor padrão. Percentual 100 aceita qualquer contexto. De 1 a 99, o ID anônimo é obrigatório e o bucket deve ser menor que o percentual.
7. Se todas as condições aplicáveis passarem, retorna o valor ativo. Expiração gera alertas de manutenção e preserva o resultado da avaliação.

## Estado e revisões

O Dashboard Nuxt encaminha as chamadas administrativas ao Fastify pelo próprio domínio. A [Central de Pedidos](../apps/central-de-pedidos/README.md) usa a API pública de avaliação com uma chave restrita ao projeto e ao ambiente. O SQLite armazena configuração, regra, histórico e auditoria com integridade referencial. Uma chamada de cópia pode registrar várias flags na mesma revisão do projeto. O rollback recebe a revisão observada na prévia e rejeita gravação se a revisão do projeto tiver mudado.

O Core considera respostas válidas por projeto, ambiente e contexto. O Vue distribui snapshots imutáveis a consumidores reativos. O módulo Nuxt avalia antes de renderizar, transfere o resultado e mantém a chave de avaliação no runtime privado do Nitro.

## Autorização RBAC

`packages/shared-types/src/index.ts` define as permissões e seus agrupamentos. `hasPermission`, `hasAnyPermission` e `hasAllPermissions` negam perfis ausentes ou desconhecidos. O backend resolve a conta no banco a cada requisição, calcula suas permissões e aplica `requirePermission` no registro central de rotas. Nenhuma declaração de perfil ou permissão recebida do cliente participa dessa decisão. As escritas revalidam a conta dentro da transação antes de modificar os recursos.

| Permissão | ADMIN | TECH_LEAD | DEVELOPER | QA | VIEWER |
| --- | --- | --- | --- | --- | --- |
| `projects:read` | Sim | Sim | Sim | Sim | Sim |
| `projects:create` | Sim | Sim | Sim | Não | Não |
| `projects:update` | Sim | Sim | Sim | Não | Não |
| `projects:delete` | Sim | Sim | Sim | Não | Não |
| `environments:read` | Sim | Sim | Sim | Sim | Sim |
| `environments:create` | Sim | Sim | Sim | Não | Não |
| `environments:update` | Sim | Sim | Sim | Não | Não |
| `environments:delete` | Sim | Sim | Sim | Não | Não |
| `flags:read` | Sim | Sim | Sim | Sim | Sim |
| `flags:create` | Sim | Sim | Sim | Não | Não |
| `flags:update` | Sim | Sim | Sim | Não | Não |
| `flags:delete` | Sim | Sim | Sim | Não | Não |
| `flags:toggle` | Sim | Sim | Sim | Sim | Não |
| `audit:read` | Sim | Sim | Não | Não | Não |
| `users:manage` | Sim | Não | Não | Não | Não |
| `roles:manage` | Sim | Não | Não | Não | Não |
| `settings:manage` | Sim | Não | Não | Não | Não |
| `integrations:manage` | Sim | Não | Não | Não | Não |

Na store Pinia `platform`, os três helpers refletem o usuário e as permissões retornados por `/auth/me`. Menus, formulários e controles reutilizam a política central. O middleware consulta a sessão em cada navegação, inclusive por URL direta. A sessão também é consultada ao recuperar o foco e a cada 30 segundos. Mudanças de perfil incrementam `sessionVersion`, invalidando imediatamente todos os cookies antigos na API; a interface exige novo login na próxima consulta. Preferências locais de tema e troca da própria senha continuam disponíveis para todas as contas autenticadas, inclusive Viewer. Essas ações pessoais não concedem acesso às configurações administrativas.

Contas com `environmentCodes = null` podem operar em qualquer ambiente permitido pela sua permissão, inclusive PROD. Listas explícitas continuam restringindo as escritas aos códigos cadastrados; Admin tem acesso integral. Toda operação que afete produção mantém a confirmação adicional e o motivo. Projetos e flags são verificados antes das alterações; ambientes são resolvidos exclusivamente dentro do projeto da flag. Respostas usam 401 para sessão inválida, 403 para permissão ou escopo insuficiente e 404 para recursos inexistentes ou ambientes fora do projeto.

## Endpoints de gerenciamento

Todos os caminhos abaixo têm o prefixo `/api/v1`:

| Contrato | Permissão / comportamento |
| --- | --- |
| `GET /auth/me` e `POST /auth/login` | Retornam o perfil canônico e suas permissões calculadas no servidor |
| `GET/POST /projects`, `GET/PATCH/DELETE /projects/:id` | Leitura/criação/edição/exclusão por permissão correspondente |
| `POST /projects/:id/environments` | `environments:create` |
| `PATCH /projects/:id/environments/:environment` (novo) | `environments:update`; aceita nome e classe, específicos do projeto |
| `DELETE /projects/:id/environments/:environment` (novo) | `environments:delete`; arquiva o vínculo sem apagar configuração e histórico |
| `GET/POST /projects/:id/flags`, `GET/PATCH/DELETE /flags/:id` | Leitura/criação/edição/exclusão por permissão correspondente |
| `PATCH /flags/:id/environments/:environment/status` (novo) | `flags:toggle`; aceita somente `enabled`, `reason` e `confirmProduction` |
| `PATCH /flags/:id/environments/:environment` | `flags:update`, inclusive quando o corpo só contém `enabled`; QA deve usar `/status` |
| Kill Switch, prévia/execução de rollback e cópia | `flags:update`; não disponíveis para QA |
| `GET /flags/:id/history`, `GET /audit`, `GET /summary` | `audit:read`; auditoria permite filtrar projeto, flag, ambiente, usuário e operação |
| `GET/POST /users`, `PATCH /users/:id/role` | `users:manage` / `roles:manage`; não permitem remover o último administrador |
| `POST /projects/:id/integrations` | `integrations:manage`; consulta de versões permanece acessível na navegação de ambientes |
| `PATCH /auth/password` | Segurança da própria conta; renova a sessão atual, invalida as anteriores e audita sem gravar senhas |
| `POST /evaluate` | Contrato do SDK preservado, com client key; independe dos perfis do dashboard |

Arquivamento mantém os dados e evita remover referências de auditoria. Um ambiente arquivado deixa de aceitar alterações e avaliação com sua chave; outros projetos e ambientes mantêm as chaves existentes. Editar nome/classe usa campos no vínculo `ProjectEnvironment`, sem alterar ambientes de outros projetos.

## Migração e auditoria

As migrations `20261203000000_rbac` para SQLite e PostgreSQL renomeiam os cinco perfis legados para `ADMIN`, `TECH_LEAD`, `DEVELOPER`, `QA` e `VIEWER`, invalidam as sessões antigas e mantêm IDs, senhas e escopos. Perfis desconhecidos permanecem sem permissões. O seed cria contas de demonstração somente quando não há usuários; executar setup em uma instalação existente não cria um novo administrador.

`ProjectEnvironment` ganha `name`, `kind` e `archived`; `AuditLog` ganha `actorRole`, `resourceType` e `resourceId`. Eventos novos registram identidade, perfil da operação, instante, tipo/ID de recurso, projeto, ambiente, antes/depois e motivo. Eventos antigos mantêm o perfil nulo porque não é possível reconstruí-lo com fidelidade. Não existem rotas de edição/exclusão de auditoria, nem para Admin. Criação de usuários, alteração de perfil e troca de senha nunca persistem credenciais no log. Snapshots também ocultam recursivamente campos com nomes de credenciais, como `password`, `token`, `accessToken` e `api_key`, mantendo os dados operacionais originais.

Os testes de `packages/shared-types/test/authorization.test.ts` percorrem as 90 combinações de perfil e permissão. `apps/dashboard/test/access.test.ts` valida URLs diretas. `apps/api/test/authorization.test.ts` chama os endpoints reais para todos os perfis, tenta forjar privilégios e alterar metadados como QA, verifica revogação de sessão, escopos, auditoria e avaliação do SDK. `apps/api/test/migration.test.ts` verifica preservação de contas e histórico, além de executar o seed em uma instalação existente. `tests/e2e/authorization.spec.ts` cobre menus, botões, leitura, ativação e revogação no navegador.

O limite geral continua em 300 requisições por minuto, configurável por `API_RATE_LIMIT_MAX`. O limite específico de login é de 15 tentativas por minuto, configurável por `API_LOGIN_RATE_LIMIT_MAX`. O Playwright usa 2.000 e 100, respectivamente, no seu servidor isolado para executar toda a matriz sem esgotar a cota compartilhada pelo proxy. Os padrões da aplicação permanecem inalterados.

Validação local em 3 de dezembro de 2026: 125 testes Vitest e 13 testes Playwright aprovados; build de todos os pacotes, verificações de tipos e ESLint aprovados. As execuções usaram bancos SQLite isolados. Os clients SQLite e PostgreSQL foram gerados a partir do mesmo schema. A migration PostgreSQL foi preparada, mas não foi executada no Neon configurado. A implantação deve aplicar as migrations com o setup habitual; todas as sessões legadas precisarão de novo login.

## Arquivos da entrega

Criados:

- `apps/api/prisma/migrations/20261203000000_rbac/migration.sql`
- `apps/api/prisma/postgresql/migrations/20261203000000_rbac/migration.sql`
- `apps/api/src/domain/audit.ts`
- `apps/api/test/authorization.test.ts`
- `apps/api/test/migration.test.ts`
- `apps/dashboard/test/access.test.ts`
- `packages/shared-types/test/authorization.test.ts`
- `tests/e2e/authorization.spec.ts`

Modificados:

- `.env.example`
- `README.md`
- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/seed.ts`
- `apps/api/src/adapters/integrations.ts`
- `apps/api/src/app.ts`
- `apps/api/src/config.ts`
- `apps/api/src/providers/auth.ts`
- `apps/api/src/repositories/flags.ts`
- `apps/api/src/routes.ts`
- `apps/api/src/schemas/contracts.ts`
- `apps/api/src/services/admin.ts`
- `apps/api/src/services/evaluate.ts`
- `apps/api/test/api.test.ts`
- `apps/api/test/evaluation.test.ts`
- `apps/dashboard/app/components/EnvironmentEditor.vue`
- `apps/dashboard/app/layouts/default.vue`
- `apps/dashboard/app/middleware/session.global.ts`
- `apps/dashboard/app/pages/audit.vue`
- `apps/dashboard/app/pages/projects/[project]/compare.vue`
- `apps/dashboard/app/pages/projects/[project]/environments.vue`
- `apps/dashboard/app/pages/projects/[project]/flags/[flag].vue`
- `apps/dashboard/app/pages/projects/[project]/flags/index.vue`
- `apps/dashboard/app/pages/projects/[project]/index.vue`
- `apps/dashboard/app/pages/projects/index.vue`
- `apps/dashboard/app/pages/settings.vue`
- `apps/dashboard/app/pages/users.vue`
- `apps/dashboard/app/services/access.ts`
- `apps/dashboard/app/services/flags.ts`
- `apps/dashboard/app/stores/platform.ts`
- `docs/architecture.md`
- `docs/demo.md`
- `packages/shared-types/src/index.ts`
- `playwright.config.ts`
- `tests/e2e/flag-tabs.spec.ts`
- `tests/e2e/platform.spec.ts`
