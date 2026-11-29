# SDK para Nuxt 4

Adicione `@feature-control/nuxt` como dependência workspace e gere o módulo com `pnpm --filter @feature-control/nuxt... build`.

```ts
export default defineNuxtConfig({
  modules: ['@feature-control/nuxt'],
  featureFlags: {
    project: 'ecommerce',
    environment: 'UAT3',
    refreshInterval: 10_000,
    keys: ['bemobi-payment', 'max-installments'],
  },
})
```

No servidor Nitro, defina `NUXT_FEATURE_FLAGS_API_URL` e `NUXT_FEATURE_FLAGS_CLIENT_KEY`. A URL padrão é `http://127.0.0.1:4100`. Para a demonstração, use `demo-ecommerce-UAT3`.

O módulo disponibiliza `useFeatureFlag`, `useFeatureFlags` e o componente `FeatureFlag`. Para trocar o contexto de uma aplicação já montada, chame `useFeatureFlags().client.setContext({ anonymousId: 'demo-456' })`. Use o campo `context` do módulo para atributos anônimos comuns ao primeiro render. O SSR cria uma instância por aplicação/requisição. A hidratação recebe o mapa avaliado, revisão e escopo inicial. O polling começa após a montagem. A rota Nitro usa a chave do runtime privado e aplica o escopo fixo. O campo `keys` limita o conjunto transferido. Sem esse campo, o módulo transfere todas as flags avaliadas do escopo.

A integração também funciona com `ssr: false`, mantendo o servidor Nitro disponível para a avaliação. Para um site estático sem Nitro, use diretamente o SDK Vue com uma chave pública.
