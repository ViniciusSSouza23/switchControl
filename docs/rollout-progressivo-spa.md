# Rollout progressivo de feature flags em um SPA

O SPA é publicado com o fluxo atual e o novo. A equipe controla o percentual no dashboard, a API decide qual valor vale para cada usuário e o SDK atualiza a interface na próxima sincronização bem-sucedida. Assim, o percentual pode mudar com a aplicação já aberta. [Instalação do SDK](instalacao-aplicacao-real.md)

## Como a API escolhe o grupo

1. No dashboard, selecione o ambiente da flag. Configure o percentual na aba **Rollout** e habilite a flag na aba **Ambientes**.
2. O SDK envia o projeto, o ambiente e o contexto do usuário ao endpoint de avaliação. O contexto inclui um identificador estável no campo `anonymousId`.
3. Para cada flag, a API combina a chave da flag, o projeto, o ambiente e o identificador com SHA-256. O resultado vira uma posição fixa entre 0, inclusive, e 100, exclusivo. Um rollout de 10% inclui os IDs com posição menor que 10.
4. A API devolve o valor avaliado. No Vue, `useFeatureFlag` atualiza o componente que escolhe o fluxo a exibir.

Ao aumentar o percentual, quem já estava abaixo do limite permanece no grupo e outros IDs passam a entrar. Isso vale enquanto a flag, o projeto, o ambiente, o ID e a elegibilidade pelas regras de segmentação continuarem os mesmos. Uma mesma conta pode cair em grupos diferentes em UAT3 e em PROD, pois o ambiente faz parte do cálculo. O percentual se aplica aos IDs elegíveis e a proporção observada pode variar em amostras pequenas. [Implementação da avaliação](../apps/api/src/domain/evaluation.ts)

## Escolha um identificador estável

| Público | Identificador | Efeito |
| --- | --- | --- |
| Usuário logado | ID opaco e estável da conta fornecido pelo backend da aplicação | A conta permanece na mesma posição em dispositivos diferentes. |
| Visitante | UUID gerado no navegador e salvo em `localStorage` | A posição permanece estável nas próximas visitas no mesmo perfil de navegador e na mesma origem. Limpar o armazenamento gera um novo ID na próxima visita. |

Use um ID de 1 a 100 caracteres, com letras, números, hífen ou sublinhado. Envie um identificador próprio para o rollout e mantenha e-mail, CPF e outros dados pessoais fora do contexto de avaliação.

## Envie o contexto no SPA

No exemplo abaixo, o SPA começa com um ID persistente de visitante. Depois do login, a aplicação passa o ID de rollout da conta. No logout, volta ao ID de visitante. Execute este código no navegador em HTTPS ou localhost, onde `crypto.randomUUID()` está disponível.

```ts
import { createFeatureFlags } from '@feature-control/vue'

const storageKey = 'loja-web:rollout-id'
const visitorId = localStorage.getItem(storageKey) ?? crypto.randomUUID()
localStorage.setItem(storageKey, visitorId)

const visitorContext = { anonymousId: visitorId, channel: 'web' }

export const flags = createFeatureFlags({
  apiUrl: import.meta.env.VITE_FLAGS_API_URL,
  project: import.meta.env.VITE_FLAGS_PROJECT,
  environment: import.meta.env.VITE_FLAGS_ENVIRONMENT,
  clientKey: import.meta.env.VITE_FLAGS_CLIENT_KEY,
  context: visitorContext,
  refreshInterval: 10_000,
})

export function updateRolloutIdentity(accountRolloutId?: string) {
  flags.client.setContext({
    ...visitorContext,
    anonymousId: accountRolloutId ?? visitorId,
  })
}
```

Registre `flags` com `app.use(flags)` e chame `updateRolloutIdentity` quando carregar ou trocar a sessão da aplicação. Ao encerrar a sessão, chame `updateRolloutIdentity()` para restaurar o contexto do visitante. Se a conta já estiver carregada na inicialização, use seu ID no contexto inicial. `setContext` substitui o contexto completo, então inclua também os atributos usados na segmentação, como `channel` ou `uf`. [Integração Vue](vue.md)

No componente, use o valor da flag para renderizar o checkout correspondente.

```vue
<script setup lang="ts">
import { useFeatureFlag } from '@feature-control/vue'
import CheckoutAtual from './CheckoutAtual.vue'
import NovoCheckout from './NovoCheckout.vue'

const mostrarNovo = useFeatureFlag<boolean>('novo-checkout', false)
</script>

<template>
  <NovoCheckout v-if="mostrarNovo" />
  <CheckoutAtual v-else />
</template>
```

## Teste com três contas em UAT3

O exemplo usa o projeto `loja-web`, o ambiente `UAT3` e a flag booleana `novo-checkout`. Configure o valor padrão e o valor de desligamento como `false`, o valor ativo como `true` e deixe a segmentação vazia. As posições foram calculadas com a implementação da API para esse escopo.

| `anonymousId` | Posição | Rollout de 10% | Rollout de 50% | Rollout de 100% |
| --- | --- | --- | --- | --- |
| `conta-e` | 5,69 | Novo checkout | Novo checkout | Novo checkout |
| `conta-f` | 40,32 | Checkout atual | Novo checkout | Novo checkout |
| `conta-c` | 88,20 | Checkout atual | Checkout atual | Novo checkout |

1. Abra três sessões de teste com esses IDs. Use contas de homologação ou passe cada ID no contexto ao inicializar o SDK.
2. Salve **10%** na aba **Rollout** antes de habilitar a flag em **Ambientes**. Confira o resultado nas três sessões após a sincronização.
3. Aumente para **50%** com as páginas abertas e confira a coluna de 50%. Repita com **100%** para incluir todos os IDs elegíveis.
4. Volte a **10%** para reduzir o grupo ou use **Histórico** para restaurar uma configuração anterior. Para interromper a liberação, use o **Kill Switch**, que aplica o valor de desligamento.

## Segmente antes de aplicar o percentual

Se a configuração exigir `uf = SP`, um rollout de 10% se aplica aos IDs elegíveis de SP. A API avalia essa regra antes do percentual. Com a flag habilitada e o Kill Switch desligado, 0% devolve o valor padrão. De 1% a 99%, a API também devolve o padrão quando o contexto vem sem `anonymousId`. A 100%, qualquer contexto que passe nas regras recebe o valor ativo, inclusive um contexto sem ID. [Ordem de avaliação](architecture.md#ordem-de-avaliação)

Para testar percentuais intermediários na Central de Pedidos, acrescente o `anonymousId` à configuração do SDK. A configuração atual envia apenas `channel: 'web'`. [Configuração da Central de Pedidos](../apps/central-de-pedidos/src/flags.ts)

Use as flags do SPA para escolher o fluxo de interface. Mantenha a autorização e as regras de negócio no backend da aplicação.
