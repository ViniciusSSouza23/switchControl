<script setup lang="ts">
import { environmentKinds } from '@feature-control/shared-types'
import type { Environment, EnvironmentKind } from '@feature-control/shared-types'
import { api } from '~/services/api'
const store = usePlatform()
const { data: project, status, error, refresh, slug } = useProject()
const keys = useAsyncData(() => 'public-keys:' + slug.value, () => api<{ environmentCode: string; publicKey: string }[]>('/projects/' + slug.value + '/client-keys'))
const events = useAsyncData(() => 'deployment:' + slug.value, () => api<{ deployed: Record<string, string> }>('/projects/' + slug.value + '/integrations'))
const change = useChange()
const show = ref(false)
const editing = ref<Environment | null>(null)
const form = reactive({ code: '', name: '', kind: 'development' as EnvironmentKind })
const kinds = environmentKinds
const labels = { development: 'Desenvolvimento', quality: 'Homologação', production: 'Produção' }
function add() {
  const data = { ...form }
  const current = editing.value
  change.request(current ? 'Editar ambiente' : 'Cadastrar ambiente', data.kind === 'production' || current?.kind === 'production', async (body) => {
    await api('/projects/' + slug.value + '/environments' + (current ? '/' + current.code : ''), {
      method: current ? 'PATCH' : 'POST', body: { ...(current ? { name: data.name, kind: data.kind } : data), ...body },
    })
    show.value = false
    editing.value = null
    await Promise.all([refresh(), keys.refresh(), store.loadProjects()])
  })
}
function edit(item: Environment | null) {
  editing.value = item
  Object.assign(form, item ?? { code: '', name: '', kind: 'development' })
  show.value = true
}
function archive(item: Environment) {
  change.request('Arquivar ambiente ' + item.code, item.kind === 'production', async (body) => {
    await api('/projects/' + slug.value + '/environments/' + item.code, { method: 'DELETE', body })
    await Promise.all([refresh(), keys.refresh(), store.loadProjects()])
  })
}
</script>
<template>
  <header class="page-heading"><div><h1>Ambientes</h1><p>Escopos de configuração e versões implantadas.</p></div><ElButton v-if="project?.status === 'active' && store.hasPermission('environments:create')" type="primary" @click="edit(null)">Novo ambiente</ElButton></header>
  <ProjectTabs :project="slug" />
  <form v-if="show && store.hasPermission(editing ? 'environments:update' : 'environments:create')" class="panel fields" style="margin-bottom:15px" @submit.prevent="add">
    <div class="split"><label>Código<input v-model="form.code" :disabled="!!editing" pattern="[A-Z][A-Z0-9_\-]{1,23}" required></label><label>Nome<input v-model="form.name" minlength="2" maxlength="80" required></label></div>
    <label>Classe<select v-model="form.kind"><option v-for="kind in kinds" :key="kind" :value="kind">{{ labels[kind] }}</option></select></label><div class="actions"><ElButton type="primary" native-type="submit">Continuar</ElButton><ElButton @click="show = false">Cancelar</ElButton></div>
  </form>
  <LoadState :pending="status === 'pending'" :error="error" @retry="refresh()"><div class="panel table-wrap"><table>
    <thead><tr><th>Ambiente</th><th>Classe</th><th>Client key pública</th><th>Versão implantada (simulação)</th><th v-if="project?.status === 'active' && store.hasAnyPermission(['environments:update', 'environments:delete'])">Ações</th></tr></thead>
    <tbody><tr v-for="item in project?.environments" :key="item.code"><td><span class="pill" :class="{ prod: item.kind === 'production' }">{{ item.code }}</span><small>{{ item.name }}</small></td><td>{{ labels[item.kind] }}</td><td><code>{{ keys.data.value?.find(({ environmentCode }) => environmentCode === item.code)?.publicKey ?? '—' }}</code></td><td>{{ events.data.value?.deployed[item.code] ?? 'Desconhecida' }}</td><td v-if="project?.status === 'active' && store.hasAnyPermission(['environments:update', 'environments:delete'])"><div class="actions"><ElButton v-if="store.hasPermission('environments:update')" @click="edit(item)">Editar</ElButton><ElButton v-if="store.hasPermission('environments:delete')" type="danger" plain @click="archive(item)">Arquivar</ElButton></div></td></tr></tbody>
  </table></div></LoadState>
  <ChangeDialog :change="change" />
</template>
