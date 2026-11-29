<script setup lang="ts">
import { hasRole, mayWriteEnvironment, permissions } from '@feature-control/shared-types'
import type { FeatureFlag } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { allFlags, configuration } from '~/services/flags'
const store = usePlatform()
const { data: project, slug } = useProject()
const { data, status, error, refresh } = useAsyncData(() => 'comparison:' + slug.value, async () => (await allFlags(slug.value)).filter((flag) => flag.status === 'active'))
const selections = ref<string[]>([])
const source = ref('ST1')
const target = ref(store.environment)
const change = useChange()
const destinations = computed(() => {
  if (!hasRole(store.user, permissions.configureFlag)) return []
  return project.value?.environments.filter((item) => mayWriteEnvironment(store.user, item)) ?? []
})
const differs = (flag: FeatureFlag, code: string) => JSON.stringify(configuration(flag, code)) !== JSON.stringify(configuration(flag, source.value))
watch(() => project.value?.environments, (items) => {
  if (!items?.some(({ code }) => code === source.value)) source.value = items?.[0]?.code ?? ''
  if (!destinations.value.some(({ code }) => code === target.value)) target.value = destinations.value[0]?.code ?? ''
  selections.value = []
}, { immediate: true })
function copy() {
  const selected = project.value
  if (!selected) return
  const from = source.value, to = target.value, flagIds = [...selections.value]
  const production = selected.environments.some(({ code, kind }) => kind === 'production' && [from, to].includes(code))
  change.request('Copiar ' + flagIds.length + ' configuração(ões) de ' + from + ' para ' + to, production, async (body) => {
    await api('/projects/' + selected.id + '/compare/copy', { method: 'POST', body: { ...body, source: from, target: to, flagIds } })
    await refresh()
    selections.value = []
  })
}
</script>
<template>
  <header class="page-heading"><div><h1>Comparação de ambientes</h1><p>Os destaques indicam configurações diferentes da origem selecionada.</p></div></header>
  <ProjectTabs :project="slug" />
  <div class="toolbar">
    <label class="inline">Origem
      <ElSelect v-model="source" aria-label="Origem">
        <ElOption v-for="item in project?.environments" :key="item.code" :value="item.code" :label="item.code" />
      </ElSelect>
    </label>
    <label v-if="destinations.length" class="inline">Destino
      <ElSelect v-model="target" aria-label="Destino">
        <ElOption v-for="item in destinations" :key="item.code" :value="item.code" :label="item.code" />
      </ElSelect>
    </label>
    <ElButton v-if="destinations.length && project?.status === 'active'" type="primary" :disabled="!source || !target || source === target || !selections.length" @click="copy">Copiar selecionadas ({{ selections.length }})</ElButton>
  </div>
  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.length" @retry="refresh()">
    <div class="panel table-wrap"><table><thead><tr><th>Feature</th><th v-for="item in project?.environments" :key="item.code" :class="{ prod: item.kind === 'production' }">{{ item.code }}</th></tr></thead>
    <tbody><tr v-for="flag in data" :key="flag.id"><td><label class="inline"><input v-if="destinations.length && project?.status === 'active'" v-model="selections" type="checkbox" :value="flag.id" :aria-label="'Selecionar ' + flag.key"><NuxtLink :to="'/projects/' + slug + '/flags/' + flag.id">{{ flag.name }}</NuxtLink></label></td>
      <td v-for="{ code } in project?.environments" :key="code"><span class="pill" :title="JSON.stringify(configuration(flag, code))" :class="{ on: configuration(flag, code).enabled && !configuration(flag, code).killSwitch, warn: differs(flag, code) }">{{ configuration(flag, code).killSwitch ? 'Kill' : configuration(flag, code).enabled ? 'ON' : 'OFF' }}{{ differs(flag, code) ? ' · ≠' : '' }}</span></td>
    </tr></tbody></table></div>
  </LoadState>
  <ChangeDialog :change="change" />
</template>
