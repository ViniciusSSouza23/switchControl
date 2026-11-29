<script setup lang="ts">
import { flagCategories, hasRole, mayWriteEnvironment, permissions } from '@feature-control/shared-types'
import type { FeatureFlag, Page } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { categoryLabels, configuration } from '~/services/flags'
const store = usePlatform()
const { data: project, slug } = useProject()
const change = useChange()
const filter = reactive({ q: '', owner: '', status: '', category: '', sort: 'name', direction: 'asc' })
const search = reactive({ q: '', owner: '' })
const page = ref(1)
const show = ref(false)
const environment = computed(() => project.value?.environments.find(({ code }) => code === store.environment))
const selectedCode = computed(() => environment.value?.code ?? '')
const canViewHistory = computed(() => hasRole(store.user, permissions.configureFlag))
const query = computed(() => ({ ...filter, page: page.value, environment: selectedCode.value || undefined,
  category: filter.category || undefined, status: filter.status || undefined }))
watch([() => ({ ...filter }), selectedCode], () => { page.value = 1 }, { flush: 'sync' })
const { data, status, error, refresh } = useAsyncData(() => 'flags:' + slug.value, () =>
  api<Page<FeatureFlag>>('/projects/' + slug.value + '/flags', { query: query.value }), { watch: [query] })
const base = computed(() => '/projects/' + slug.value + '/flags/')

function create(data: Record<string, unknown>) {
  change.request('Criar feature flag', false, async (body) => {
    const flag = await api<FeatureFlag>('/projects/' + slug.value + '/flags', { method: 'POST', body: { ...body, ...data } })
    show.value = false
    await navigateTo(base.value + flag.id)
  })
}
function toggle(flag: FeatureFlag) {
  const selected = environment.value
  if (!selected) return false
  const enabled = !configuration(flag, selected.code).enabled
  change.request((enabled ? 'Ativar ' : 'Desativar ') + flag.key + ' em ' + selected.code, selected.kind === 'production', async (body) => {
    await api('/flags/' + flag.id + '/environments/' + selected.code, { method: 'PATCH', body: { ...body, enabled } })
    await refresh()
  })
  return false
}
function expired(flag: FeatureFlag) { return flag.expiresAt !== null && Date.parse(flag.expiresAt) < Date.now() }
</script>
<template>
  <header class="page-heading"><div><h1>Feature flags</h1><p>{{ project?.name }}</p></div><ElButton v-if="project?.status === 'active' && hasRole(store.user, permissions.createFlag)" type="primary" @click="show = !show"><Icon name="lucide:plus" /> Nova flag</ElButton></header>
  <ProjectTabs :project="slug" />
  <FlagForm v-if="show" style="margin-bottom:15px" @submit="create" @cancel="show = false" />
  <div class="toolbar">
    <EnvironmentSelect v-if="project?.environments.length" v-model="store.environment" :environments="project.environments" />
    <ElInput v-model="search.q" class="toolbar-search" type="search" aria-label="Buscar flags" placeholder="Buscar por chave, nome ou descrição" @change="filter.q = $event" />
    <ElSelect v-model="filter.status" aria-label="Status" :empty-values="[null, undefined]">
      <ElOption value="" label="Todos os status" />
      <ElOption value="enabled" label="Ativadas" />
      <ElOption value="disabled" label="Desativadas" />
      <ElOption value="archived" label="Arquivadas" />
      <ElOption value="expired" label="Expiradas" />
    </ElSelect>
    <ElSelect v-model="filter.category" aria-label="Categoria" :empty-values="[null, undefined]">
      <ElOption value="" label="Todas as categorias" />
      <ElOption v-for="item in flagCategories" :key="item" :value="item" :label="categoryLabels[item]" />
    </ElSelect>
    <ElInput v-model="search.owner" class="toolbar-search" aria-label="Responsável" placeholder="Responsável" @change="filter.owner = $event" />
    <ElSelect v-model="filter.sort" aria-label="Ordenar por"><ElOption value="name" label="Nome" /><ElOption value="key" label="Chave" /><ElOption value="updatedAt" label="Atualização" /></ElSelect>
    <ElSelect v-model="filter.direction" aria-label="Direção da ordenação"><ElOption value="asc" label="Crescente" /><ElOption value="desc" label="Decrescente" /></ElSelect>
  </div>
  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
    <div class="panel table-wrap"><table><thead><tr><th>Flag</th><th>Categoria</th><th>Responsável</th><th>Estado · {{ selectedCode }}</th><th v-if="canViewHistory">Histórico</th></tr></thead>
      <tbody><tr v-for="flag in data?.items" :key="flag.id" :data-testid="'flag-' + flag.key"><td><NuxtLink :to="base + flag.id">{{ flag.name }}</NuxtLink><small><code>{{ flag.key }}</code> <span v-if="expired(flag)" class="pill warn">Expirada</span></small></td>
      <td>{{ categoryLabels[flag.category] }}</td><td>{{ flag.owner || '—' }}</td><td>
        <span v-if="flag.status === 'archived'" class="pill">Arquivada</span>
        <span v-else-if="configuration(flag, selectedCode).killSwitch" class="pill warn">Kill Switch</span>
        <ElSwitch
          v-else-if="environment && mayWriteEnvironment(store.user, environment) && project?.status === 'active'"
          :model-value="configuration(flag, selectedCode).enabled"
          :aria-label="flag.key + ' em ' + selectedCode"
          :before-change="() => toggle(flag)"
          active-text="Ativada"
          inactive-text="Desativada"
          inline-prompt
          title="Alterar ativação neste ambiente"
        />
        <span v-else class="pill" :class="{ on: configuration(flag, selectedCode).enabled }">{{ configuration(flag, selectedCode).enabled ? 'Ativada' : 'Desativada' }}</span>
      </td><td v-if="canViewHistory"><NuxtLink :to="{ path: base + flag.id, query: { tab: 'history' } }">Ver histórico</NuxtLink></td></tr></tbody>
    </table></div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>
  <ChangeDialog :change="change" />
</template>
