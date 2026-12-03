<script setup lang="ts">
import type { Project } from '@feature-control/shared-types'
import { api } from '~/services/api'
const store = usePlatform()
const { data: project, status, error, refresh, slug } = useProject()
const change = useChange()
const form = reactive({ name: '', slug: '', description: '' })
const editing = ref(false)
function edit() {
  if (!project.value) return
  const { name, slug, description } = project.value
  Object.assign(form, { name, slug, description })
  editing.value = true
}
function update(archive = false) {
  const current = project.value
  if (!current) return
  const data = { ...form }
  const production = (archive || data.slug !== current.slug) && current.environments.some(({ kind }) => kind === 'production')
  change.request(archive ? 'Arquivar projeto' : 'Salvar projeto', production, async (body) => {
    const result = await api<Project>('/projects/' + current.id, { method: archive ? 'DELETE' : 'PATCH', body: archive ? body : { ...data, ...body } })
    editing.value = false
    await store.loadProjects()
    if (result.slug !== slug.value) await navigateTo('/projects/' + result.slug)
    else await refresh()
  })
}
</script>
<template>
  <LoadState :pending="status === 'pending'" :error="error" @retry="refresh()">
    <template v-if="project">
      <header class="page-heading"><div><h1>{{ project.name }}</h1><p>{{ project.description }}</p></div><div v-if="store.hasAnyPermission(['projects:update', 'projects:delete']) && project.status === 'active'" class="actions"><ElButton v-if="store.hasPermission('projects:update')" @click="edit">Editar projeto</ElButton><ElButton v-if="store.hasPermission('projects:delete')" type="danger" plain @click="update(true)">Arquivar projeto</ElButton></div></header>
      <ProjectTabs :project="slug" />
      <form v-if="editing && store.hasPermission('projects:update')" class="panel fields" style="margin-bottom:15px" @submit.prevent="update()">
        <div class="split"><label>Nome<input v-model="form.name" required minlength="2" maxlength="100"></label><label>Slug<input v-model="form.slug" required maxlength="64" pattern="[a-z][a-z0-9]*(?:-[a-z0-9]+)*"></label></div>
        <label>Descrição<textarea v-model="form.description" maxlength="500" /></label><div class="actions"><ElButton type="primary" native-type="submit">Continuar</ElButton><ElButton @click="editing = false">Cancelar</ElButton></div>
      </form>
      <div class="cards"><div class="panel metric"><strong>{{ project.flagCount }}</strong><span>Flags cadastradas e ativas no catálogo</span></div><div class="panel metric"><strong>{{ project.environments.length }}</strong><span>Ambientes</span></div><div class="panel metric"><strong>{{ project.revision }}</strong><span>Revisão</span></div><div class="panel metric"><strong>{{ project.status === 'active' ? 'Ativo' : 'Arquivado' }}</strong><span>Status</span></div></div>
      <section class="panel stack"><h2>Dados do projeto</h2><p>ID {{ project.id }} · <code>{{ project.slug }}</code></p><p>Criado em {{ new Date(project.createdAt).toLocaleString('pt-BR') }} · Atualizado em {{ new Date(project.updatedAt).toLocaleString('pt-BR') }}</p></section>
    </template>
  </LoadState>
  <ChangeDialog :change="change" />
</template>
