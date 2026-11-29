<script setup lang="ts">
import { hasRole, permissions } from '@feature-control/shared-types'
import type { Page, Project } from '@feature-control/shared-types'
import { api } from '~/services/api'
const store = usePlatform()
const page = ref(1)
const { data, status, error, refresh } = useAsyncData('projects-list', () => api<Page<Project>>('/projects', { query: { page: page.value } }), { watch: [page] })
const change = useChange()
const form = reactive({ name: '', slug: '', description: '' })
const show = ref(false)
function create() {
  const data = { ...form }
  change.request('Criar projeto', false, async (body) => {
    const project = await api<Project>('/projects', { method: 'POST', body: { ...data, ...body } })
    show.value = false
    await store.loadProjects()
    await navigateTo('/projects/' + project.slug)
  })
}
</script>
<template>
  <header class="page-heading"><div><h1>Projetos</h1><p>Gerencie o catálogo de aplicações da plataforma.</p></div><ElButton v-if="hasRole(store.user, permissions.createProject)" type="primary" @click="show = !show"><Icon name="lucide:plus" /> Novo projeto</ElButton></header>
  <form v-if="show" class="panel fields" style="margin-bottom:15px" @submit.prevent="create">
    <div class="split"><label>Nome<input v-model="form.name" required minlength="2" maxlength="100"></label><label>Slug<input v-model="form.slug" required maxlength="64" pattern="[a-z][a-z0-9]*(?:-[a-z0-9]+)*"></label></div>
    <label>Descrição<textarea v-model="form.description" maxlength="500" /></label><div class="actions"><ElButton type="primary" native-type="submit">Continuar</ElButton><ElButton @click="show = false">Cancelar</ElButton></div>
  </form>
  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
    <div class="panel table-wrap"><table><thead><tr><th>Projeto</th><th>Slug</th><th>Ambientes</th><th>Flags ativas no catálogo</th><th>Status</th></tr></thead><tbody>
      <tr v-for="item in data?.items" :key="item.id"><td><NuxtLink :to="'/projects/' + item.slug">{{ item.name }}</NuxtLink><small>{{ item.description }}</small></td><td><code>{{ item.slug }}</code></td><td>{{ item.environments.length }}</td><td>{{ item.flagCount }}</td><td><span class="pill" :class="{ on: item.status === 'active' }">{{ item.status === 'active' ? 'Ativo' : 'Arquivado' }}</span></td></tr>
    </tbody></table></div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>
  <ChangeDialog :change="change" />
</template>
