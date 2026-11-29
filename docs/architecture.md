# Arquitetura

## Implementação incremental

1. Definir contratos, schema SQLite, migrations, seed e avaliação.
2. Implementar SDK Core, plugin Vue e sincronização por polling.
3. Conectar dashboard, autenticação, projetos, flags, ambientes, comparação e auditoria.
4. Integrar rollback, segmentação, rollout, Kill Switch e Nuxt SSR.
5. Adicionar análise de manutenção e adapters experimentais.
6. Validar os fluxos com Vitest e Playwright, revisar execução local e Docker.

## Contratos

- Operações administrativas usam sessão autenticada e autorização por perfil e classe de ambiente. Operações de avaliação usam uma chave pública com escopo de projeto e ambiente.
- `POST /api/v1/evaluate` recebe projeto, ambiente e contexto anônimo. Responde com revisão do projeto e mapa de valores JSON avaliados. Regras, justificativas e histórico ficam na API administrativa.
- Cada mudança administrativa incrementa a revisão do projeto, registra a auditoria e, quando altera uma configuração, preserva o snapshot correspondente. As escritas pertencem à mesma transação SQLite.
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
