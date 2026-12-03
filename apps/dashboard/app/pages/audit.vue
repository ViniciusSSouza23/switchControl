<script setup lang="ts">
import type { AuditEvent, Page } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { roleLabels } from '~/services/access'
const store = usePlatform()
const project = ref('')
const environment = ref('')
const actor = ref('')
const operation = ref('')
const page = ref(1)
const expanded = ref('')
watch([project, environment, actor, operation], () => { page.value = 1 }, { flush: 'sync' })
const { data, status, error, refresh } = useAsyncData('audit', () => api<Page<AuditEvent>>('/audit', { query: {
  project: project.value || undefined, environment: environment.value || undefined, page: page.value,
  actor: actor.value || undefined, operation: operation.value || undefined,
} }), { watch: [project, environment, actor, operation, page] })
</script>
<template>
  <header class="page-heading"><div><h1>Auditoria</h1><p>Histórico de alterações administrativas e respectivas revisões.</p></div><ElButton @click="refresh()">Atualizar</ElButton></header>
  <div class="toolbar">
    <label class="inline">Usuário<input v-model.lazy="actor" maxlength="80" aria-label="Filtrar por usuário"></label>
    <label class="inline">Operação<input v-model.lazy="operation" maxlength="100" aria-label="Filtrar por operação"></label>
    <label class="inline">Projeto
      <ElSelect v-model="project" aria-label="Projeto" :empty-values="[null, undefined]" @change="environment = ''">
        <ElOption value="" label="Todos os projetos" />
        <ElOption v-for="item in store.projects" :key="item.id" :value="item.slug" :label="item.name" />
      </ElSelect>
    </label>
    <label v-if="project" class="inline">Ambiente
      <ElSelect v-model="environment" aria-label="Ambiente" :empty-values="[null, undefined]">
        <ElOption value="" label="Todos os ambientes" />
        <ElOption v-for="item in store.projects.find(({ slug }) => slug === project)?.environments" :key="item.code" :value="item.code" :label="item.code" />
      </ElSelect>
    </label>
  </div>
  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
    <div class="panel table-wrap"><table><thead><tr><th>Data e hora</th><th>Operação / motivo</th><th>Usuário</th><th>Projeto</th><th>Ambiente</th><th>Flag</th><th>Revisão</th><th>Valores</th></tr></thead><tbody>
      <template v-for="event in data?.items" :key="event.id"><tr><td>{{ new Date(event.createdAt).toLocaleString('pt-BR') }}</td><td><code>{{ event.operation }}</code><small>{{ event.reason }}</small></td><td>{{ event.actor }}<small>{{ event.actorRole ? roleLabels[event.actorRole] : 'Perfil não registrado' }}</small></td><td>{{ event.project?.name ?? 'Plataforma' }}</td><td>{{ event.environmentCode ?? '—' }}</td><td>{{ event.flag?.key ?? '—' }}</td><td>{{ event.revision ?? '—' }}</td><td><ElButton :aria-expanded="expanded === event.id" @click="expanded = expanded === event.id ? '' : event.id">Detalhes</ElButton></td></tr>
        <tr v-if="expanded === event.id"><td colspan="8"><div class="split"><div><strong>Antes</strong><pre>{{ JSON.stringify(event.before, null, 2) }}</pre></div><div><strong>Depois</strong><pre>{{ JSON.stringify(event.after, null, 2) }}</pre></div></div></td></tr>
      </template></tbody></table></div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>
</template>
