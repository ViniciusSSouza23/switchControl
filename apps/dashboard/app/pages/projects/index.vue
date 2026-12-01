<script setup lang="ts">
import { hasRole, permissions } from '@feature-control/shared-types'
import type { Page, Project } from '@feature-control/shared-types'
import { api } from '~/services/api'
const store = usePlatform()
const page = ref(1)
const { data, status, error, refresh } = useAsyncData(
  'projects-list',
  () => api<Page<Project>>('/projects', { query: { page: page.value } }),
  { watch: [page] },
)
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
  <header class="page-heading">
    <div>
      <span class="eyebrow">Organize suas aplicações</span>
      <h1>Projetos</h1>
      <p>Cada aplicação, com suas flags e ambientes em um só lugar.</p>
    </div>
    <ElButton v-if="hasRole(store.user, permissions.createProject)" type="primary" @click="show = !show"
      ><Icon name="lucide:plus" /> Novo projeto</ElButton
    >
  </header>
  <form v-if="show" class="panel fields inline-form" @submit.prevent="create">
    <header>
      <h2>Novo projeto</h2>
      <p>Dê um nome à aplicação que você quer gerenciar.</p>
    </header>
    <div class="split">
      <label>Nome<input v-model="form.name" required minlength="2" maxlength="100" /></label
      ><label
        >Slug<input v-model="form.slug" required maxlength="64" pattern="[a-z][a-z0-9]*(?:-[a-z0-9]+)*"
      /></label>
    </div>
    <label>Descrição<textarea v-model="form.description" maxlength="500" /></label>
    <div class="actions">
      <ElButton type="primary" native-type="submit">Continuar</ElButton
      ><ElButton @click="show = false">Cancelar</ElButton>
    </div>
  </form>
  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
    <div class="project-grid">
      <article v-for="item in data?.items" :key="item.id" class="panel project-card">
        <div class="project-card-top">
          <span class="project-symbol"><Icon name="lucide:folder-kanban" /></span
          ><span class="pill" :class="{ on: item.status === 'active' }">{{
            item.status === 'active' ? 'Ativo' : 'Arquivado'
          }}</span>
        </div>
        <h2>
          <NuxtLink :to="'/projects/' + item.slug">{{ item.name }}</NuxtLink>
        </h2>
        <code>{{ item.slug }}</code>
        <p class="project-card-description">
          {{ item.description || 'Um espaço para organizar suas funcionalidades e entregas.' }}
        </p>
        <dl class="project-card-meta">
          <div>
            <dt>flags</dt>
            <dd>{{ item.flagCount }}</dd>
          </div>
          <div>
            <dt>ambientes</dt>
            <dd>{{ item.environments.length }}</dd>
          </div>
        </dl>
        <footer class="project-card-foot">
          <NuxtLink class="text-link" :to="'/projects/' + item.slug + '/flags'"
            >Gerenciar flags <Icon name="lucide:arrow-right" /></NuxtLink
          ><NuxtLink class="text-link" :to="'/projects/' + item.slug + '/environments'"
            >Ambientes <Icon name="lucide:layers"
          /></NuxtLink>
        </footer>
      </article>
    </div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>
  <ChangeDialog :change="change" />
</template>
