<script setup lang="ts">
import { environmentKinds, hasRole, permissions } from '@feature-control/shared-types'
import type { EnvironmentKind } from '@feature-control/shared-types'
import { api } from '~/services/api'
const store = usePlatform()
const { data: project, status, error, refresh, slug } = useProject()
const keys = useAsyncData(() => 'public-keys:' + slug.value, () => api<{ environmentCode: string; publicKey: string }[]>('/projects/' + slug.value + '/client-keys'))
const events = useAsyncData(() => 'deployment:' + slug.value, () => api<{ deployed: Record<string, string> }>('/projects/' + slug.value + '/integrations'))
const change = useChange()
const show = ref(false)
const form = reactive({ code: '', name: '', kind: 'development' as EnvironmentKind })
const kinds = computed(() => store.user?.role === 'developer' ? ['development'] as const : environmentKinds)
const labels = { development: 'Desenvolvimento', quality: 'Homologação', production: 'Produção' }
function add() {
  const data = { ...form }
  change.request('Cadastrar ambiente', data.kind === 'production', async (body) => {
    await api('/projects/' + slug.value + '/environments', { method: 'POST', body: { ...data, ...body } })
    show.value = false
    await Promise.all([refresh(), keys.refresh(), store.loadProjects()])
  })
}
</script>
<template>
  <header class="page-heading"><div><h1>Ambientes</h1><p>Escopos de configuração e versões implantadas.</p></div><ElButton v-if="project?.status === 'active' && hasRole(store.user, permissions.createEnvironment)" type="primary" @click="show = !show">Novo ambiente</ElButton></header>
  <ProjectTabs :project="slug" />
  <form v-if="show" class="panel fields" style="margin-bottom:15px" @submit.prevent="add">
    <div class="split"><label>Código<input v-model="form.code" pattern="[A-Z][A-Z0-9_\-]{1,23}" required></label><label>Nome<input v-model="form.name" minlength="2" maxlength="80" required></label></div>
    <label>Classe<select v-model="form.kind"><option v-for="kind in kinds" :key="kind" :value="kind">{{ labels[kind] }}</option></select></label><div class="actions"><ElButton type="primary" native-type="submit">Continuar</ElButton><ElButton @click="show = false">Cancelar</ElButton></div>
  </form>
  <LoadState :pending="status === 'pending'" :error="error" @retry="refresh()"><div class="panel table-wrap"><table>
    <thead><tr><th>Ambiente</th><th>Classe</th><th>Client key pública</th><th>Versão implantada (simulação)</th></tr></thead>
    <tbody><tr v-for="item in project?.environments" :key="item.code"><td><span class="pill" :class="{ prod: item.kind === 'production' }">{{ item.code }}</span><small>{{ item.name }}</small></td><td>{{ labels[item.kind] }}</td><td><code>{{ keys.data.value?.find(({ environmentCode }) => environmentCode === item.code)?.publicKey ?? '—' }}</code></td><td>{{ events.data.value?.deployed[item.code] ?? 'Desconhecida' }}</td></tr></tbody>
  </table></div></LoadState>
  <ChangeDialog :change="change" />
</template>
