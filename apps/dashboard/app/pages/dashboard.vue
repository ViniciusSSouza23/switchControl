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
const store = usePlatform()
const metrics = [
  {
    key: 'projects',
    label: 'Projetos',
    icon: 'lucide:folder-kanban',
    detail: 'Aplicações no workspace',
    tone: 'blue',
  },
  {
    key: 'flags',
    label: 'Flags cadastradas',
    icon: 'lucide:flag',
    detail: 'Funcionalidades sob controle',
    tone: 'violet',
  },
  {
    key: 'enabled',
    label: 'Flags habilitadas',
    icon: 'lucide:toggle-right',
    detail: 'Ativas em pelo menos um ambiente',
    tone: 'green',
  },
  {
    key: 'expired',
    label: 'Flags expiradas',
    icon: 'lucide:calendar-clock',
    detail: 'Prazos de remoção vencidos',
    tone: 'amber',
  },
] as const
const operationalMetrics = [
  { key: 'inactive', label: 'Inativas' },
  { key: 'partial', label: 'Rollout parcial' },
  { key: 'killSwitch', label: 'Flags de Kill Switch' },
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
    <div>
      <span class="eyebrow">Seu workspace</span>
      <h1>Visão geral</h1>
      <p>Suas funcionalidades, do desenvolvimento à produção.</p>
    </div>
    <div class="actions">
      <ElButton :loading="status === 'pending'" @click="refresh()"
        ><Icon name="lucide:refresh-cw" /> Atualizar</ElButton
      >
      <NuxtLink v-if="store.selected" class="button" :to="'/projects/' + store.project + '/flags'"
        >Gerenciar flags <Icon name="lucide:arrow-up-right"
      /></NuxtLink>
    </div>
  </header>

  <LoadState :pending="status === 'pending'" :error="error" @retry="refresh()">
    <template v-if="data">
      <dl class="overview-summary" aria-label="Resumo de feature flags">
        <div v-for="metric in metrics" :key="metric.key" class="summary-card" :class="'tone-' + metric.tone">
          <dt>
            <span>{{ metric.label }}</span><span class="summary-icon"><Icon :name="metric.icon" /></span>
          </dt>
          <dd :class="{ error: metric.key === 'expired' && data[metric.key] > 0 }">
            <ElStatistic :value="data[metric.key]" group-separator="." />
          </dd>
          <small>{{ metric.detail }}</small>
        </div>
      </dl>

      <section v-if="store.selected" class="overview-project panel" aria-labelledby="current-project-title">
        <span class="project-symbol"><Icon name="lucide:folder-open" /></span>
        <div class="overview-project-copy">
          <span class="eyebrow">Continue no seu projeto</span>
          <h2 id="current-project-title">{{ store.selected.name }}</h2>
          <p>
            {{ store.selected.flagCount }} flags <span aria-hidden="true">·</span>
            {{ store.selected.environments.length }} ambientes <span aria-hidden="true">·</span>
            <code>{{ store.selected.slug }}</code>
          </p>
        </div>
        <NuxtLink class="text-link" :to="'/projects/' + store.project + '/flags'"
          >Abrir projeto <Icon name="lucide:arrow-right"
        /></NuxtLink>
      </section>

      <div class="overview-details">
        <section class="panel overview-panel overview-environments" aria-labelledby="overview-environments">
          <header class="overview-panel-header">
            <div>
              <h2 id="overview-environments">Distribuição por ambiente</h2>
              <p>Flags habilitadas em todos os projetos ativos.</p>
            </div>
            <span class="pill">{{ distribution.length }} ambientes</span>
          </header>
          <p v-if="!distribution.length" class="overview-empty">Sem flags ativas no catálogo.</p>
          <table v-else class="environment-table">
            <thead>
              <tr>
                <th scope="col">Ambiente</th>
                <th scope="col">Habilitadas</th>
                <th scope="col">Proporção</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="[code, value] in distribution"
                :key="code"
                :class="{ 'production-row': code === 'PROD' }"
              >
                <th scope="row">
                  <span class="environment-name"
                    ><span class="environment-dot" :class="{ production: code === 'PROD' }"></span
                    ><code>{{ code }}</code
                    ><span v-if="code === 'PROD'" class="environment-production-label">Produção</span></span
                  >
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
                    <span
                      >{{ value.enabled }} <span class="muted">/ {{ value.total }}</span></span
                    >
                  </div>
                </td>
                <td>{{ Math.round((value.enabled / Math.max(value.total, 1)) * 100) }}%</td>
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
            <div>
              <h2 id="overview-audit">Atividade recente</h2>
              <p>O histórico das suas últimas alterações.</p>
            </div>
            <NuxtLink class="overview-link" to="/audit" aria-label="Ver auditoria"
              >Ver todas <Icon name="lucide:arrow-up-right"
            /></NuxtLink>
          </header>
          <p v-if="!data.recent.length" class="overview-empty">
            As alterações aparecem aqui após o primeiro registro.
          </p>
          <ul v-else class="overview-activity">
            <li v-for="event in data.recent" :key="event.id">
              <span class="activity-marker"
                ><Icon
                  :name="
                    event.operation.startsWith('configuration')
                      ? 'lucide:sliders-horizontal'
                      : 'lucide:git-commit-horizontal'
                  "
              /></span>
              <div class="activity-copy">
                <strong>{{ operations[event.operation] ?? event.operation }}</strong>
                <span
                  ><code v-if="event.flag">{{ event.flag.key }}</code
                  ><template v-else>{{ event.project?.name ?? 'Usuários' }}</template></span
                >
                <div class="activity-meta">
                  <span
                    >{{ event.actor
                    }}<template v-if="event.environmentCode">
                      <span aria-hidden="true">·</span> {{ event.environmentCode }}</template
                    ></span
                  ><time :datetime="event.createdAt">{{ dateTime.format(new Date(event.createdAt)) }}</time>
                </div>
              </div>
            </li>
          </ul>
        </section>

        <section class="panel overview-panel overview-maintenance" aria-labelledby="overview-maintenance">
          <header class="overview-panel-header">
            <div>
              <h2 id="overview-maintenance">Atenção ao catálogo</h2>
              <p>Cuidados que mantêm suas flags organizadas.</p>
            </div>
            <span v-if="alerts.length" class="pill warn">{{ alerts.length }}</span>
          </header>
          <div v-if="!alerts.length" class="maintenance-ok">
            <Icon name="lucide:circle-check" />
            <div>
              <strong>Tudo em dia por aqui</strong>
              <p>Nenhum alerta de manutenção no catálogo.</p>
            </div>
          </div>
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
