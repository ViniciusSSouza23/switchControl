# SDK para Vue 3

Adicione `@feature-control/vue` e `@feature-control/core` como dependências workspace. Execute `pnpm --filter @feature-control/vue... build` para gerar os artefatos das bibliotecas.

```ts
import { createApp } from 'vue'
import { createFeatureFlags } from '@feature-control/vue'
import App from './App.vue'

const flags = createFeatureFlags({
  apiUrl: import.meta.env.VITE_FLAGS_API_URL,
  project: 'ecommerce',
  environment: import.meta.env.VITE_ENVIRONMENT,
  clientKey: import.meta.env.VITE_FLAGS_CLIENT_KEY,
  refreshInterval: 10_000,
  requestTimeout: 3_000,
  cacheTtl: 300_000,
  context: { anonymousId: 'demo-123', channel: 'web', segment: 'postpaid' },
})

createApp(App).use(flags).mount('#app')
```

Use a client key do ambiente exibida no dashboard. No exemplo local, a chave de E-commerce em UAT3 é `demo-ecommerce-UAT3`. Use identificadores anônimos fictícios no contexto.

```vue
<script setup lang="ts">
import { useFeatureFlag } from '@feature-control/vue'
const installments = useFeatureFlag<number>('max-installments', 6)
</script>

<template>
  <FeatureFlag name="bemobi-payment">
    <BemobiPayment />
    <template #fallback><LegacyPayment /></template>
  </FeatureFlag>
  <p>Até {{ installments }} parcelas</p>
</template>
```

A API programática fica em `flags.client`. Use `getBoolean`, `getString`, `getNumber` e `getObject` com fallback do tipo esperado. Use `setContext` para reavaliar com outro contexto, `refresh` para sincronizar sob demanda, `waitForInitialization(ms)` para aguardar o primeiro resultado e `subscribe` para receber snapshots. `getSnapshot()` expõe conexão, origem, revisão, última sincronização e duração da requisição.

O armazenamento persistente é opcional. Forneça um `CacheStorage` e, no navegador, use `localStorage` quando apropriado. O cache usa URL, projeto, ambiente, chave pública e contexto serializado de forma canônica. Ao falhar, o SDK tenta a memória válida, o armazenamento válido e, por fim, o fallback do consumidor. O SDK preserva a data da última resposta bem-sucedida durante a indisponibilidade naquele contexto. `refreshInterval: 0` executa apenas a sincronização inicial e as chamadas explícitas.

## Micro-frontends

O host cria um único `createFeatureFlagsClient(options)` para cada escopo compartilhado. Injete a mesma referência em cada aplicação com `app.use(createFeatureFlags(client))`. A instância deduplica chamadas e mantém apenas um polling. Os remotes podem se desmontar sem destruir o cliente. O host chama `client.destroy()` ao encerrar o escopo compartilhado. Use instâncias distintas quando projeto, ambiente ou contexto forem diferentes.
