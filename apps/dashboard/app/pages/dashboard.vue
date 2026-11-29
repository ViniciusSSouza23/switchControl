<script setup lang="ts">
import type { AuditEvent, HealthFinding } from '@feature-control/shared-types'
import { api } from '~/services/api'

type Summary = {
  projects: number
  flags: number
  enabled: number
  inactive: number
  expired: number
  partial: number
  killSwitch: number
  distribution: Record<string, { enabled: number; total: number }>
  findings: (HealthFinding & { project: string })[]
  recent: AuditEvent[]
}

const { data, status, error, refresh } = useAsyncData('overview', () => api<Summary>('/summary'))
const metrics = [
  { key: 'projects', label: 'Projetos' },
  { key: 'flags', label: 'Flags cadastradas' },
  { key: 'enabled', label: 'Ativas em algum ambiente' },
  { key: 'expired', label: 'Flags expiradas' },
] as const
const operationalMetrics = [
  { key: 'inactive', label: 'Inativas' },
  { key: 'partial', label: 'Rollout parcial' },
  { key: 'killSwitch', label: 'Categoria Kill Switch' },
] as const
const operations: Record<string, string> = {
  'user.created': 'Usuário cadastrado',
  'user.role-changed': 'Perfil de usuário alterado',
  'project.created': 'Projeto criado',
  'project.updated': 'Projeto editado',
  'project.archived': 'Projeto arquivado',
  'environment.added': 'Ambiente cadastrado',
  'flag.created': 'Flag criada',
  'flag.updated': 'Flag editada',
  'flag.archived': 'Flag arquivada',
  'configuration.updated': 'Configuração atualizada',
  'configuration.rollback': 'Revisão restaurada',
  'configuration.copied': 'Configuração copiada',
  'kill-switch.enabled': 'Kill Switch acionado',
  'kill-switch.disabled': 'Kill Switch desativado',
}
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const alerts = computed(
  () =>
    data.value?.findings.filter(({ kind }) => !['divergence', 'always-on', 'always-off'].includes(kind)) ??
    [],
)
const distribution = computed(() =>
  Object.entries(data.value?.distribution ?? {}).sort(([a], [b]) =>
    a === 'PROD' ? 1 : b === 'PROD' ? -1 : a.localeCompare(b, 'pt-BR', { numeric: true }),
  ),
)
</script>

<template>
  <header class="overview-heading">
    <h1>Visão geral</h1>
    <NuxtLink class="button secondary" to="/projects">
      Ver projetos <Icon name="lucide:arrow-right" />
    </NuxtLink>
  </header>

  <LoadState :pending="status === 'pending'" :error="error" @retry="refresh()">
    <template v-if="data">
      <dl class="overview-summary" aria-label="Resumo de feature flags">
        <div v-for="metric in metrics" :key="metric.key">
          <dt>{{ metric.label }}</dt>
          <dd :class="{ error: metric.key === 'expired' && data[metric.key] > 0 }">
            <ElStatistic :value="data[metric.key]" group-separator="." />
          </dd>
        </div>
      </dl>

      <div class="overview-details">
        <section class="panel overview-panel overview-environments" aria-labelledby="overview-environments">
          <header class="overview-panel-header">
            <h2 id="overview-environments">Distribuição por ambiente</h2>
          </header>
          <p v-if="!distribution.length" class="overview-empty">Sem flags ativas no catálogo.</p>
          <table v-else class="environment-table">
            <thead>
              <tr>
                <th scope="col">Ambiente</th>
                <th scope="col">Habilitadas</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="[code, value] in distribution"
                :key="code"
                :class="{ 'production-row': code === 'PROD' }"
              >
                <th scope="row">
                  <code>{{ code }}</code>
                </th>
                <td>
                  <div class="environment-level">
                    <ElProgress
                      :aria-label="'Flags habilitadas em ' + code"
                      :percentage="(value.enabled / Math.max(value.total, 1)) * 100"
                      :stroke-width="5"
                      :show-text="false"
                      :color="code === 'PROD' ? 'var(--production)' : 'var(--chart)'"
                    />
                    <span>{{ value.enabled }}</span>
                  </div>
                </td>
                <td>{{ value.total }}</td>
              </tr>
            </tbody>
          </table>
          <dl class="operations-metrics">
            <div v-for="metric in operationalMetrics" :key="metric.key">
              <dt>{{ metric.label }}</dt>
              <dd><ElStatistic :value="data[metric.key]" group-separator="." /></dd>
            </div>
          </dl>
        </section>

        <section class="panel overview-panel overview-audit" aria-labelledby="overview-audit">
          <header class="overview-panel-header">
            <h2 id="overview-audit">Alterações recentes</h2>
            <NuxtLink class="overview-link" to="/audit">Ver auditoria</NuxtLink>
          </header>
          <p v-if="!data.recent.length" class="overview-empty">
            As alterações aparecem aqui após o primeiro registro.
          </p>
          <ul v-else class="overview-activity">
            <li v-for="event in data.recent" :key="event.id">
              <div>
                <strong>{{ event.flag?.key ?? event.project?.name ?? 'Usuários' }}</strong>
                <span>
                  {{ operations[event.operation] ?? event.operation }} ·
                  {{ event.environmentCode ?? event.project?.name ?? 'Plataforma' }} · {{ event.actor }}
                </span>
              </div>
              <time :datetime="event.createdAt">{{ dateTime.format(new Date(event.createdAt)) }}</time>
            </li>
          </ul>
        </section>

        <section class="panel overview-panel overview-maintenance" aria-labelledby="overview-maintenance">
          <header class="overview-panel-header">
            <h2 id="overview-maintenance">Alertas de manutenção</h2>
          </header>
          <p v-if="!alerts.length" class="overview-empty">Sem alertas de manutenção.</p>
          <ul v-else class="maintenance-list">
            <li v-for="item in alerts.slice(0, 8)" :key="item.project + item.flag + item.kind">
              <strong :class="{ error: item.kind === 'expired' }">{{ item.flag }}</strong>
              <span>{{ item.project }} · {{ item.evidence }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </LoadState>
</template>
