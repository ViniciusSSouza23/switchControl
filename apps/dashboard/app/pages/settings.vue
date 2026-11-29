<script setup lang="ts">
import { api } from '~/services/api'
const store = usePlatform()
const mode = useColorMode()
const change = useChange()
const labels = {
  github: { 'pr-opened': 'PR aberto', 'pr-updated': 'PR atualizado', 'pr-approved': 'PR aprovado', merged: 'Merge realizado', release: 'Release publicada' },
  'azure-devops': { 'pipeline-started': 'Pipeline iniciada', 'pipeline-completed': 'Pipeline concluída', deployed: 'Deploy realizado', 'deploy-failed': 'Deploy com falha' },
}
type Provider = keyof typeof labels
type Event = { id: string; provider: Provider; event: string; version: string | null; environmentCode: string | null; references: string[]; unknown: string[]; createdAt: string }
type History = { total: number; limit: number; items: Event[] }
const page = ref(1)
const form = reactive({ provider: 'github' as Provider, event: 'pr-opened', environment: 'UAT3', version: 'v1.0.0-demo', code: "useFeatureFlag('bemobi-payment', false)" })
const canSimulate = computed(() => store.selected?.status === 'active' && ['administrator','tech-lead'].includes(store.user?.role ?? ''))
const request = useAsyncData(() => 'integration-events:' + store.project, () =>
  store.project ? api<History>('/projects/' + store.project + '/integrations', { query: { page: page.value } }) : Promise.resolve({ items: [], total: 0, limit: 25 }), { watch: [page] })
watch(() => form.provider, (provider) => { form.event = Object.keys(labels[provider])[0] ?? '' })
watch(() => store.selected, (project) => {
  page.value = 1
  if (!project?.environments.some(({ code }) => code === form.environment)) form.environment = project?.environments[0]?.code ?? ''
}, { flush: 'sync' })
function simulate() {
  const { provider, environment, event, version, code } = form
  const project = store.project
  const production = provider === 'azure-devops' && store.selected?.environments.some((item) => item.code === environment && item.kind === 'production')
  const data = provider === 'github' ? { provider, event, version, code } : { provider, event, version, environment }
  change.request('Registrar evento de demonstração', !!production, async (body) => {
    await api('/projects/' + project + '/integrations', { method: 'POST', body: { ...body, ...data } })
    page.value = 1
    await request.refresh()
  })
}
</script>
<template>
  <header class="page-heading"><div><h1>Configurações</h1><p>Preferências da interface e integrações de demonstração.</p></div></header>
  <div class="toolbar"><ProjectSelect /></div>
  <div class="split" style="margin-bottom:16px">
    <section class="panel stack"><h2>Conta e aparência</h2><p>{{ store.user?.name }} · {{ store.user?.role }}</p>
      <label class="inline">Tema
        <ElSelect v-model="mode.preference" class="theme-select" aria-label="Tema">
          <ElOption value="system" label="Sistema" />
          <ElOption value="light" label="Claro" />
          <ElOption value="dark" label="Escuro" />
        </ElSelect>
      </label>
      <ChangePasswordForm />
    </section>
    <form v-if="canSimulate" class="panel fields" @submit.prevent="simulate"><div class="actions"><h2>Simular evento</h2><span class="pill warn">Mock local</span></div>
      <div class="split"><label>Integração<select v-model="form.provider"><option value="github">GitHub</option><option value="azure-devops">Azure DevOps</option></select></label>
        <label>Evento<select v-model="form.event"><option v-for="(label, id) in labels[form.provider]" :key="id" :value="id">{{ label }}</option></select></label></div>
      <label v-if="form.provider === 'azure-devops'">Ambiente<select v-model="form.environment" required><option v-for="{ code } in store.selected?.environments" :key="code">{{ code }}</option></select></label>
      <label>Versão<input v-model="form.version" maxlength="80" :required="form.provider === 'azure-devops'"></label>
      <label v-if="form.provider === 'github'">Alterações fictícias<textarea v-model="form.code" maxlength="16000" rows="3" /></label>
      <div><ElButton type="primary" native-type="submit">Continuar</ElButton></div>
    </form>
  </div>
  <h2 style="margin-bottom:10px">Eventos simulados · {{ store.selected?.name ?? 'Selecione um projeto' }}</h2>
  <LoadState :pending="request.status.value === 'pending'" :error="request.error.value" :empty="!request.data.value?.items.length" @retry="request.refresh()">
    <div class="panel table-wrap"><table><thead><tr><th>Evento</th><th>Ambiente</th><th>Versão</th><th>Flags</th><th>Data e hora</th></tr></thead><tbody>
      <tr v-for="item in request.data.value?.items" :key="item.id"><td><strong>{{ item.event }}</strong><small>{{ item.provider }}</small></td><td>{{ item.environmentCode || '—' }}</td><td>{{ item.version || '—' }}</td><td>{{ item.references.join(', ') || '—' }}<small v-if="item.unknown.length" class="error">Não cadastradas · {{ item.unknown.join(', ') }}</small></td><td>{{ new Date(item.createdAt).toLocaleString('pt-BR') }}</td></tr>
    </tbody></table></div>
    <Pagination v-if="request.data.value" v-model="page" :total="request.data.value.total" :limit="request.data.value.limit" />
  </LoadState>
  <ChangeDialog :change="change" />
</template>
