<script setup lang="ts">
import { flagCategories, mayWriteEnvironment } from '@feature-control/shared-types'
import type { FeatureFlag, Page } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { categoryLabels, configuration } from '~/services/flags'

const store = usePlatform()
const { data: project, slug } = useProject()
const change = useChange()
const filter = reactive({ q: '', owner: '', status: '', category: '', sort: 'name', direction: 'asc' })
const search = ref('')
const page = ref(1)
const show = ref(false)
const filtersOpen = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    filter.q = value.trim()
  }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
const extraFilters = computed(
  () =>
    Number(Boolean(filter.category)) +
    Number(Boolean(filter.owner)) +
    Number(filter.sort !== 'name') +
    Number(filter.direction !== 'asc'),
)
const hasFilters = computed(() => Boolean(filter.q || filter.status || extraFilters.value))
function clearFilters() {
  search.value = ''
  clearTimeout(searchTimer)
  Object.assign(filter, { q: '', owner: '', status: '', category: '', sort: 'name', direction: 'asc' })
}
const environment = computed(() => project.value?.environments.find(({ code }) => code === store.environment))
const selectedCode = computed(() => environment.value?.code ?? '')
const canEditEnvironment = computed(() =>
  Boolean(
    environment.value &&
    mayWriteEnvironment(store.user, environment.value) &&
    project.value?.status === 'active',
  ),
)
const canViewHistory = computed(() => store.hasPermission('audit:read'))
const query = computed(() => ({
  ...filter,
  page: page.value,
  environment: selectedCode.value || undefined,
  category: filter.category || undefined,
  status: filter.status || undefined,
}))
watch(
  [() => ({ ...filter }), selectedCode],
  () => {
    page.value = 1
  },
  { flush: 'sync' },
)
const { data, status, error, refresh } = useAsyncData(
  () => 'flags:' + slug.value,
  () => api<Page<FeatureFlag>>('/projects/' + slug.value + '/flags', { query: query.value }),
  { watch: [query] },
)
const base = computed(() => '/projects/' + slug.value + '/flags/')
const typeIcons = {
  boolean: 'lucide:toggle-right',
  number: 'lucide:hash',
  string: 'lucide:type',
  json: 'lucide:braces',
}
const typeLabels = { boolean: 'Booleano', number: 'Número', string: 'Texto', json: 'JSON' }

function create(data: Record<string, unknown>) {
  change.request('Criar feature flag', false, async (body) => {
    const flag = await api<FeatureFlag>('/projects/' + slug.value + '/flags', {
      method: 'POST',
      body: { ...body, ...data },
    })
    show.value = false
    await navigateTo(base.value + flag.id)
  })
}
function toggle(flag: FeatureFlag) {
  const selected = environment.value
  if (!selected) return false
  const enabled = !configuration(flag, selected.code).enabled
  change.request(
    (enabled ? 'Ativar ' : 'Desativar ') + flag.key + ' em ' + selected.code,
    selected.kind === 'production',
    async (body) => {
      await api('/flags/' + flag.id + '/environments/' + selected.code + '/status', {
        method: 'PATCH',
        body: { ...body, enabled },
      })
      await refresh()
    },
  )
  return false
}
function expired(flag: FeatureFlag) {
  return flag.expiresAt !== null && Date.parse(flag.expiresAt) < Date.now()
}
</script>

<template>
  <header class="page-heading">
    <div>
      <span class="eyebrow">{{ project?.name ?? 'Seu projeto' }}</span>
      <h1>Feature flags</h1>
      <p>Controle o que está disponível em cada ambiente.</p>
    </div>
    <ElButton
      v-if="project?.status === 'active' && store.hasPermission('flags:create')"
      type="primary"
      @click="show = !show"
      ><Icon name="lucide:plus" /> Nova flag</ElButton
    >
  </header>
  <ProjectTabs :project="slug" />
  <FlagForm v-if="show && store.hasPermission('flags:create')" class="inline-form" @submit="create" @cancel="show = false" />

  <section
    v-if="project?.environments.length"
    class="environment-scope"
    :class="{ prod: environment?.kind === 'production' }"
    aria-label="Ambiente de edição"
  >
    <div class="environment-scope-start">
      <span class="scope-icon"><Icon name="lucide:layers" /></span
      ><EnvironmentSelect v-model="store.environment" :environments="project.environments" />
    </div>
    <p class="scope-description">
      <Icon :name="environment?.kind === 'production' ? 'lucide:shield-alert' : 'lucide:info'" />{{
        environment?.kind === 'production'
          ? 'Produção: alterações exigem confirmação adicional.'
          : 'As alterações afetam somente o ambiente selecionado.'
      }}
    </p>
  </section>

  <div class="flag-filters">
    <div class="toolbar">
      <ElInput
        v-model="search"
        class="toolbar-search"
        type="search"
        aria-label="Buscar flags"
        placeholder="Buscar por nome, chave ou descrição"
        clearable
        ><template #prefix><Icon name="lucide:search" /></template
      ></ElInput>
      <ElSelect v-model="filter.status" aria-label="Status" :empty-values="[null, undefined]">
        <ElOption value="" label="Todos os status" /><ElOption value="enabled" label="Ativadas" /><ElOption
          value="disabled"
          label="Desativadas"
        /><ElOption value="archived" label="Arquivadas" /><ElOption value="expired" label="Expiradas" />
      </ElSelect>
      <ElButton
        :aria-expanded="filtersOpen"
        aria-controls="advanced-flag-filters"
        @click="filtersOpen = !filtersOpen"
        ><Icon name="lucide:sliders-horizontal" /> Filtros
        <span v-if="extraFilters" class="filter-count">{{ extraFilters }}</span></ElButton
      >
    </div>
    <div v-if="filtersOpen" id="advanced-flag-filters" class="advanced-filters">
      <label
        >Categoria<ElSelect v-model="filter.category" aria-label="Categoria" :empty-values="[null, undefined]"
          ><ElOption value="" label="Todas as categorias" /><ElOption
            v-for="item in flagCategories"
            :key="item"
            :value="item"
            :label="categoryLabels[item]" /></ElSelect
      ></label>
      <label
        >Responsável<ElInput
          v-model="filter.owner"
          aria-label="Responsável"
          placeholder="Nome ou equipe"
          clearable
      /></label>
      <label
        >Ordenar por<ElSelect v-model="filter.sort" aria-label="Ordenar por"
          ><ElOption value="name" label="Nome" /><ElOption value="key" label="Chave" /><ElOption
            value="updatedAt"
            label="Última atualização" /></ElSelect
      ></label>
      <label
        >Direção<ElSelect v-model="filter.direction" aria-label="Direção da ordenação"
          ><ElOption value="asc" label="Crescente" /><ElOption value="desc" label="Decrescente" /></ElSelect
      ></label>
    </div>
  </div>
  <div class="results-heading">
    <span
      ><strong
        >{{ data?.total ?? 0 }} {{ data?.total === 1 ? 'flag encontrada' : 'flags encontradas' }}</strong
      >
      <span v-if="selectedCode">&nbsp;em {{ selectedCode }}</span></span
    ><ElButton v-if="hasFilters" link @click="clearFilters"><Icon name="lucide:x" /> Limpar filtros</ElButton
    ><span v-else>Configurações independentes por ambiente</span>
  </div>

  <LoadState
    :pending="status === 'pending'"
    :error="error"
    :empty="!data?.items.length"
    :message="
      hasFilters
        ? 'Nenhuma flag corresponde aos filtros. Experimente outra busca.'
        : 'Seu catálogo está pronto para a primeira feature flag.'
    "
    @retry="refresh()"
  >
    <div class="panel table-wrap flags-list-wrap" tabindex="0" aria-label="Lista de feature flags">
      <table class="flags-table">
        <thead>
          <tr>
            <th>Flag</th>
            <th>Categoria</th>
            <th>Responsável</th>
            <th>Estado · {{ selectedCode }}</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="flag in data?.items" :key="flag.id" :data-testid="'flag-' + flag.key">
            <td>
              <div class="flag-identity">
                <span class="flag-type-icon" :title="typeLabels[flag.type]"
                  ><Icon :name="typeIcons[flag.type]"
                /></span>
                <div>
                  <NuxtLink :to="base + flag.id">{{ flag.name }}</NuxtLink><small
                    ><code>{{ flag.key }}</code
                    ><span v-if="expired(flag)" class="pill warn">Expirada</span></small
                  >
                </div>
              </div>
            </td>
            <td>
              <span class="pill">{{ categoryLabels[flag.category] }}</span>
            </td>
            <td>
              <span :class="{ muted: !flag.owner }">{{ flag.owner || 'Sem responsável' }}</span>
            </td>
            <td>
              <span v-if="flag.status === 'archived'" class="pill">Arquivada</span>
              <span v-else-if="configuration(flag, selectedCode).killSwitch" class="pill warn"
                >Kill Switch</span
              >
              <div v-else class="flag-status" :class="{ 'is-on': configuration(flag, selectedCode).enabled }">
                <ElSwitch
                  v-if="canEditEnvironment"
                  :model-value="configuration(flag, selectedCode).enabled"
                  :aria-label="flag.key + ' em ' + selectedCode"
                  :before-change="() => toggle(flag)"
                  title="Alterar ativação neste ambiente"
                />
                <span>{{ configuration(flag, selectedCode).enabled ? 'Ativada' : 'Desativada' }}</span>
              </div>
            </td>
            <td>
              <div class="flag-row-actions">
                <NuxtLink
                  class="settings-link"
                  :to="{ path: base + flag.id, query: { tab: 'environments' } }"
                  :aria-label="(canEditEnvironment ? 'Configurar ' : 'Consultar ') + flag.name"
                  :title="canEditEnvironment ? 'Configurar ambiente' : 'Consultar configuração'"
                  ><Icon name="lucide:settings-2" />
                  {{ canEditEnvironment ? 'Configurar' : 'Consultar' }}</NuxtLink
                ><NuxtLink v-if="canViewHistory" :to="{ path: base + flag.id, query: { tab: 'history' } }"
                  >Histórico</NuxtLink
                >
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>
  <ChangeDialog :change="change" />
</template>
