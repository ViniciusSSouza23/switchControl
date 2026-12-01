<script setup lang="ts">
import { hasRole, mayWriteEnvironment, permissions } from '@feature-control/shared-types'
import type { FeatureFlag } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { categoryLabels, writableFlag } from '~/services/flags'
const route = useRoute()
const store = usePlatform()
const { data: project, slug, refresh: reloadProject } = useProject()
const id = computed(() => String(route.params.flag))
const { data, status, error, refresh } = useAsyncData(
  () => 'flag:' + id.value,
  () => api<FeatureFlag>('/flags/' + id.value),
)
const flag = computed(() => (data.value?.projectId === project.value?.id ? data.value : undefined))
const selected = computed(() => project.value?.environments.find((item) => item.code === store.environment))
const canConfigure = computed(() => hasRole(store.user, permissions.configureFlag))
const tabs = computed(() => ({
  overview: 'Visão geral',
  environments: 'Ambientes',
  targeting: 'Segmentação',
  rollout: 'Rollout',
  ...(canConfigure.value ? { history: 'Histórico' } : {}),
  integration: 'Integração',
}))
const tab = computed(() =>
  Object.hasOwn(tabs.value, String(route.query.tab)) ? String(route.query.tab) : 'overview',
)
const usesEnvironment = computed(() =>
  ['environments', 'targeting', 'rollout', 'history', 'integration'].includes(tab.value),
)
const canToggle = computed(
  () =>
    !!selected.value &&
    project.value?.status === 'active' &&
    flag.value?.status === 'active' &&
    mayWriteEnvironment(store.user, selected.value),
)
const canWrite = computed(() => canConfigure.value && canToggle.value)
const editing = ref(false)
const change = useChange()
async function reload() {
  await Promise.all([refresh(), reloadProject()])
}
function update(patch: Record<string, unknown>, archive = false) {
  if (!project.value) return
  const needsConfirmation =
    (archive || Object.hasOwn(patch, 'defaultValue')) &&
    project.value.environments.some(({ kind }) => kind === 'production')
  const flagId = id.value
  change.request(
    archive ? 'Arquivar feature flag' : 'Editar feature flag',
    needsConfirmation,
    async (body) => {
      await api('/flags/' + flagId, { method: archive ? 'DELETE' : 'PATCH', body: { ...body, ...patch } })
      editing.value = false
      await reload()
    },
  )
}
</script>
<template>
  <header class="page-heading">
    <div>
      <h1>{{ flag?.name ?? 'Feature flag' }}</h1>
      <p>
        {{ project?.name }}
        <template v-if="flag"
          >· <code>{{ flag.key }}</code></template
        >
      </p>
    </div>
    <div v-if="writableFlag(store.user, project, flag) && flag && tab === 'overview'" class="actions">
      <ElButton @click="editing = !editing">Editar flag</ElButton
      ><ElButton type="danger" plain @click="update({}, true)">Arquivar flag</ElButton>
    </div>
  </header>
  <nav class="tabs" aria-label="Detalhes da flag">
    <NuxtLink
      v-for="(label, key) in tabs"
      :key="key"
      v-slot="{ href, navigate }"
      :to="{ path: route.path, query: key === 'overview' ? {} : { tab: key } }"
      custom
    >
      <a :href="href ?? undefined" :aria-current="tab === key ? 'page' : undefined" @click="navigate">{{
        label
      }}</a>
    </NuxtLink>
  </nav>
  <LoadState
    :pending="status === 'pending'"
    :error="error"
    :empty="!flag"
    message="Flag indisponível neste projeto."
    @retry="refresh()"
  >
    <template v-if="flag">
      <div v-if="usesEnvironment && project?.environments.length" class="toolbar">
        <EnvironmentSelect v-model="store.environment" :environments="project.environments" />
      </div>
      <template v-if="tab === 'overview'">
        <FlagForm v-if="editing" :key="flag.id" :flag="flag" @submit="update" @cancel="editing = false" />
        <section v-else class="panel stack">
          <div class="actions">
            <span class="pill">{{ categoryLabels[flag.category] }}</span><span class="pill">{{
              flag.type
            }}</span
            ><span v-if="flag.status === 'archived'" class="pill warn">Arquivada</span>
          </div>
          <p>{{ flag.description || 'Sem descrição' }}</p>
          <p>
            Responsável · {{ flag.owner || 'Sem responsável' }}<br />Prazo ·
            {{ flag.expiresAt ? new Date(flag.expiresAt).toLocaleDateString('pt-BR') : 'Sem prazo'
            }}<br />Tags · {{ flag.tags.join(', ') || '—' }}
          </p>
          <div>
            <strong>Valor padrão</strong>
            <pre>{{ JSON.stringify(flag.defaultValue, null, 2) }}</pre>
          </div>
          <p class="muted">
            Criada em {{ new Date(flag.createdAt).toLocaleString('pt-BR') }} · Atualizada em
            {{ new Date(flag.updatedAt).toLocaleString('pt-BR') }}
          </p>
        </section>
      </template>
      <EnvironmentEditor
        v-else-if="selected && ['environments', 'targeting', 'rollout'].includes(tab)"
        :flag="flag"
        :environment="selected"
        :section="tab"
        :writable="canWrite"
        :toggle-only="tab === 'environments' && canToggle && !canWrite"
        @saved="reload"
      />
      <FlagHistory
        v-else-if="selected && tab === 'history'"
        :flag-id="flag.id"
        :environment="selected"
        :writable="canWrite"
        @saved="reload"
      />
      <FlagIntegration
        v-else-if="tab === 'integration'"
        :flag="flag"
        :project="slug"
        :environment="store.environment"
      />
    </template>
  </LoadState>
  <ChangeDialog :change="change" />
</template>
