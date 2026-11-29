<script setup lang="ts">
import type { FeatureFlag } from '@feature-control/shared-types'
const props = defineProps<{ flag: FeatureFlag; project: string; environment: string }>()
const store = usePlatform()
const literal = computed(() => JSON.stringify(props.flag.defaultValue))
const vue = computed(() => "import { createFeatureFlags, useFeatureFlag } from '@feature-control/vue'\n\n" +
  "app.use(createFeatureFlags({\n  apiUrl: import.meta.env.VITE_FLAGS_API_URL,\n  project: " + JSON.stringify(props.project) +
  ",\n  environment: " + JSON.stringify(props.environment) + ",\n  clientKey: import.meta.env.VITE_FLAGS_CLIENT_KEY,\n  refreshInterval: 10000\n}))\n\n" +
  "// Dentro de setup()\nconst value = useFeatureFlag(" + JSON.stringify(props.flag.key) + ", " + literal.value + ")")
const nuxt = computed(() => "export default defineNuxtConfig({\n  modules: ['@feature-control/nuxt'],\n  featureFlags: { project: " +
  JSON.stringify(props.project) + ", environment: " + JSON.stringify(props.environment) + " }\n})")
async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); store.notify('Exemplo copiado.') }
  catch { store.notify('A área de transferência está indisponível. Selecione o trecho para copiar.', true) }
}
</script>
<template>
  <div class="stack">
    <section class="panel"><div class="actions"><h2>Vue 3</h2><ElButton @click="copy(vue)">Copiar Vue</ElButton></div><pre><code>{{ vue }}</code></pre></section>
    <section class="panel"><div class="actions"><h2>Nuxt 4</h2><ElButton @click="copy(nuxt)">Copiar Nuxt</ElButton></div><pre><code>{{ nuxt }}</code></pre><p class="muted">Configure a chave no servidor em <code>NUXT_FEATURE_FLAGS_CLIENT_KEY</code>.</p></section>
  </div>
</template>
