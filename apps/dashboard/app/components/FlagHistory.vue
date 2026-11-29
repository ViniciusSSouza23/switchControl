<script setup lang="ts">
import type { Configuration, Environment, FlagRevision, Page } from '@feature-control/shared-types'
import { api, errorMessage } from '~/services/api'
const props = defineProps<{ flagId: string; environment: Environment; writable: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const page = ref(1)
const message = ref('')
const change = useChange()
const candidate = ref<{ before: Configuration; after: Configuration; revision: number; target: number }>()
const busy = ref(false)
const request = useAsyncData(() => 'history:' + props.flagId + ':' + props.environment.code,
  () => api<Page<FlagRevision>>('/flags/' + props.flagId + '/history', { query: { environment: props.environment.code, page: page.value } }), { watch: [page] })
const { data, status, error, refresh } = request
watch(() => props.environment.code, () => { page.value = 1; candidate.value = undefined; message.value = '' }, { flush: 'sync' })
async function preview(revision: number) {
  const environment = props.environment.code
  message.value = ''
  busy.value = true
  try {
    const result = await api<{ before: Configuration; after: Configuration; revision: number }>('/flags/' + props.flagId + '/rollback/preview', { method: 'POST', body: { environment, revision } })
    if (environment === props.environment.code) candidate.value = { ...result, target: revision }
  } catch (cause) { message.value = errorMessage(cause) }
  finally { busy.value = false }
}
function rollback() {
  const selected = candidate.value
  const environment = props.environment
  if (!selected) return
  change.request('Restaurar revisão ' + selected.target + ' em ' + environment.code, environment.kind === 'production', async (body) => {
    await api('/flags/' + props.flagId + '/rollback', { method: 'POST', body: {
      ...body, environment: environment.code, revision: selected.target, expectedRevision: selected.revision,
    } })
    candidate.value = undefined
    page.value = 1
    await refresh()
    emit('saved')
  })
}
</script>
<template>
  <div class="stack">
    <div v-if="candidate" class="panel stack">
      <h2>Prévia da restauração · revisão {{ candidate.target }}</h2>
      <div class="split"><div><strong>Configuração atual</strong><pre>{{ JSON.stringify(candidate.before, null, 2) }}</pre></div><div><strong>Configuração a restaurar</strong><pre>{{ JSON.stringify(candidate.after, null, 2) }}</pre></div></div>
      <div class="actions"><ElButton type="primary" @click="rollback">Restaurar revisão</ElButton><ElButton @click="candidate = undefined">Fechar prévia</ElButton></div>
    </div>
    <p v-if="message" class="error" role="alert">{{ message }}</p>
    <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
      <div class="panel table-wrap"><table><thead><tr><th>Revisão</th><th>Data e hora</th><th>Configuração</th><th v-if="writable">Rollback</th></tr></thead>
      <tbody><tr v-for="item in data?.items" :key="item.id"><td>{{ item.revision }}</td><td>{{ new Date(item.createdAt).toLocaleString('pt-BR') }}</td><td><details><summary>{{ item.snapshot.killSwitch ? 'Kill Switch' : item.snapshot.enabled ? 'Ativada' : 'Desativada' }} · {{ item.snapshot.rollout }}%</summary><pre>{{ JSON.stringify(item.snapshot, null, 2) }}</pre></details></td><td v-if="writable"><ElButton :disabled="busy" @click="preview(item.revision)">Ver prévia</ElButton></td></tr></tbody></table></div>
      <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
    </LoadState>
  </div>
  <ChangeDialog :change="change" />
</template>
