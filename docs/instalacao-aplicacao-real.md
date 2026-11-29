# Instalação de feature flags em aplicações Vue e Nuxt

Conecte uma aplicação existente ao Switch Control para alterar funcionalidades pelo dashboard entre deploys. O exemplo usa uma loja com o projeto `loja-web`, o ambiente `UAT3` e a flag booleana `novo-checkout`. Você precisa de uma instância do dashboard e da API acessível em homologação. [Execução da plataforma](../README.md#executar-localmente)

## Cadastre o projeto e a flag

1. No dashboard, abra **Projetos → Novo projeto**. Cadastre **Loja Web** com o slug `loja-web`.
2. Em **Feature flags → Nova flag**, cadastre a chave `novo-checkout` com tipo `boolean`, categoria **Release** e valor padrão `false`. Informe o motivo ao confirmar cada cadastro. Comece com a flag desativada em **UAT3**.
3. Abra **Ambientes** no projeto e copie a **Client key pública** da linha **UAT3**. Use juntos o slug, o código do ambiente e a chave dessa linha.

## Instale os pacotes do SDK

Use Node.js 22.16 a 24 e pnpm 10.11.0 para gerar os pacotes. Para integrar fora do monorepo com os pacotes atuais, gere arquivos `.tgz` na raiz do repositório da plataforma. Crie o diretório de destino e substitua o caminho do exemplo por seu caminho absoluto.

```sh
pnpm install --frozen-lockfile
pnpm --filter "@feature-control/vue..." build
pnpm -r --filter "@feature-control/vue..." pack --pack-destination "<diretorio-absoluto>"
```

Para **Nuxt 4**, use o filtro `@feature-control/nuxt...` nos dois últimos comandos. Ele inclui o módulo e suas dependências. Todos os pacotes do SDK usados no exemplo têm a versão `0.1.0`.

No repositório da aplicação, coloque os arquivos gerados em `vendor/`. Mescle esta configuração com o `package.json` existente para resolver as dependências internas pelos arquivos locais.

```json
{
  "pnpm": {
    "overrides": {
      "@feature-control/shared-types": "file:./vendor/feature-control-shared-types-0.1.0.tgz",
      "@feature-control/core": "file:./vendor/feature-control-core-0.1.0.tgz",
      "@feature-control/vue": "file:./vendor/feature-control-vue-0.1.0.tgz"
    }
  }
}
```

Em uma aplicação **Vue 3.5 ou posterior da linha 3 com Vite**, instale o plugin Vue.

```sh
pnpm add ./vendor/feature-control-vue-0.1.0.tgz
```

Em uma aplicação **Nuxt 4 com Nitro**, instale o módulo e o plugin Vue. Os composables do módulo referenciam o plugin Vue a partir do projeto consumidor.

```sh
pnpm add ./vendor/feature-control-vue-0.1.0.tgz ./vendor/feature-control-nuxt-0.1.0.tgz
```

Disponibilize o lockfile e os arquivos de `vendor/` no ambiente de build da aplicação. Os manifestos atuais usam `private: true`. Se a equipe publicar uma versão do SDK em um registro privado, configure o escopo `@feature-control` para esse registro e instale os pacotes publicados como dependências da aplicação.

## Configure uma aplicação Vue com Vite

No ambiente de build da aplicação, defina estas variáveis. Para desenvolvimento local, use o `.env.local` da aplicação consumidora. Use a URL base da API, que o SDK complementa com `/api/v1/evaluate`.

```dotenv
VITE_FLAGS_API_URL=https://flags-api.hml.example.com
VITE_FLAGS_PROJECT=loja-web
VITE_FLAGS_ENVIRONMENT=UAT3
VITE_FLAGS_CLIENT_KEY=<chave-publica-de-uat3>
```

Para a chamada direta do navegador, inclua a origem da aplicação em `CORS_ORIGINS` no ambiente do serviço da API, junto das origens autorizadas que já estiverem em uso. A origem tem protocolo, domínio e porta, quando aplicável. Se usar Docker Compose, declare a variável em `services.api.environment`.

```dotenv
CORS_ORIGINS=https://loja.hml.example.com,https://flags.hml.example.com
```

Registre o plugin uma vez em `src/main.ts`, antes de montar a aplicação. Preserve os demais plugins já registrados.

```ts
import { createApp } from 'vue'
import { createFeatureFlags } from '@feature-control/vue'
import App from './App.vue'

const flags = createFeatureFlags({
  apiUrl: import.meta.env.VITE_FLAGS_API_URL,
  project: import.meta.env.VITE_FLAGS_PROJECT,
  environment: import.meta.env.VITE_FLAGS_ENVIRONMENT,
  clientKey: import.meta.env.VITE_FLAGS_CLIENT_KEY,
  refreshInterval: 10_000,
  requestTimeout: 3_000,
  cacheTtl: 30_000,
})

createApp(App).use(flags).mount('#app')
```

Leia a flag no componente que controla o checkout. O segundo argumento define o fallback usado pelo componente.

```vue
<script setup lang="ts">
import { useFeatureFlag } from '@feature-control/vue'

const novoCheckout = useFeatureFlag<boolean>('novo-checkout', false)
</script>

<template>
  <p v-if="novoCheckout">Novo checkout</p>
  <p v-else>Checkout atual</p>
</template>
```

Gere o build da aplicação com as variáveis de homologação e publique-o como de costume. O exemplo sincroniza a cada 10 segundos e pode usar o último resultado válido em memória por até 30 segundos em caso de falha. Quando usar variáveis `VITE_`, gere um novo build para mudar a URL, o ambiente ou a chave. As alterações no valor da flag chegam pelo polling. [Opções do SDK Vue](vue.md)

## Configure uma aplicação Nuxt com Nitro

Acrescente o módulo ao `nuxt.config.ts` e configure as chaves que a aplicação usa.

```ts
export default defineNuxtConfig({
  modules: ['@feature-control/nuxt'],
  featureFlags: {
    project: 'loja-web',
    environment: 'UAT3',
    keys: ['novo-checkout'],
    refreshInterval: 10_000,
    requestTimeout: 3_000,
  },
})
```

Defina as variáveis no processo do servidor Nitro em homologação. O endereço da API precisa ser acessível a partir desse servidor.

```dotenv
NODE_ENV=production
NUXT_FEATURE_FLAGS_API_URL=https://flags-api.hml.example.com
NUXT_FEATURE_FLAGS_CLIENT_KEY=<chave-publica-de-uat3>
```

Use o composable que o módulo importa automaticamente.

```vue
<script setup lang="ts">
const novoCheckout = useFeatureFlag<boolean>('novo-checkout', false)
</script>

<template>
  <p v-if="novoCheckout">Novo checkout</p>
  <p v-else>Checkout atual</p>
</template>
```

Gere o build com o modo de depuração desligado e inicie o servidor Nitro com as variáveis de homologação. Os comandos abaixo usam o preset padrão de servidor Node.js. [Implantação do Nuxt em Node.js](https://nuxt.com/docs/4.x/getting-started/deployment#nodejs-server)

```sh
pnpm exec nuxt build
node .output/server/index.mjs
```

O primeiro render pode usar a avaliação feita no servidor. Depois que a aplicação monta, o navegador sincroniza pela rota Nitro na própria origem, e a chave fica no runtime privado do servidor. O cache padrão do SDK usado pelo módulo vale por até cinco minutos. Para sites estáticos servidos sem Nitro, use a integração Vue com chave pública. [Opções do módulo Nuxt](nuxt.md)

## Valide em homologação

1. Abra a aplicação e confira **Checkout atual** com a flag desativada.
2. No dashboard, em **Loja Web → Feature flags**, selecione **UAT3**, ative `novo-checkout` e informe o motivo.
3. Com a mesma página aberta, confira **Novo checkout** após uma avaliação bem-sucedida. Compare com outro ambiente para verificar o isolamento.
4. Na aba **Histórico** da flag em **UAT3**, gere a prévia da revisão anterior e restaure-a com um motivo. Confira o retorno a **Checkout atual** e os registros em **Auditoria**.
5. Bloqueie temporariamente as requisições de avaliação no navegador de teste. Confira o último valor durante a validade do cache, o retorno ao fallback do componente após a expiração e a recuperação ao liberar as requisições.

Para liberar a flag para uma parte do público, configure o `anonymousId` no SPA e valide a mudança de percentual com os mesmos IDs. [Rollout progressivo em um SPA](rollout-progressivo-spa.md)

## Diagnostique falhas comuns

| Sintoma | O que conferir |
| --- | --- |
| A API retorna 401 ou 403 | Confira se o cabeçalho `x-client-key` está presente e se a chave pertence ao projeto e ao ambiente enviados. |
| O navegador indica erro de CORS | Confira se `CORS_ORIGINS` no serviço da API inclui a origem exata da aplicação. |
| O Nitro retorna 502 | Confira a conectividade do servidor Nitro com a API e as variáveis privadas do processo. |
| O servidor Nuxt falha ao carregar `timing.js` após um build com `DEBUG` | Remova `DEBUG` do ambiente de build, deixe `debug` desligado na configuração do Nuxt e gere o build novamente. [Configuração de depuração do Nuxt](https://nuxt.com/docs/4.x/api/nuxt-config#debug) |
| A aplicação permanece no checkout atual | Confira se a flag está ativa no ambiente correto, se o valor ativo é `true` e se o SDK recebe respostas válidas. |

Use a client key pública do projeto e ambiente para avaliação. Mantenha as credenciais administrativas na plataforma e aplique as permissões de negócio no backend da aplicação.
