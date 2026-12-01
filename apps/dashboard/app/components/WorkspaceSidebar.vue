<script setup lang="ts">
import { homePath } from '~/services/access'
type NavigationItem = { path: string; label: string; icon: string }
defineProps<{
  items: NavigationItem[]
  projectLinks: NavigationItem[]
  activePath?: string
  mobile?: boolean
}>()
const emit = defineEmits<{ navigate: [] }>()
const store = usePlatform()

async function selectProject(slug: string) {
  store.project = slug
  emit('navigate')
  await navigateTo('/projects/' + slug + '/flags')
}
</script>

<template>
  <div class="sidebar-content">
    <div class="sidebar-top">
      <NuxtLink
        class="brand-link"
        :to="homePath(store.user)"
        aria-label="Página inicial do Switch Control"
        @click="emit('navigate')"
      >
        <WorkspaceBrand />
      </NuxtLink>
      <ElButton
        v-if="mobile"
        class="icon-button menu-close"
        aria-label="Fechar menu"
        title="Fechar menu"
        autofocus
        @click="emit('navigate')"
      >
        <Icon name="lucide:x" />
      </ElButton>
    </div>

    <div class="project-picker">
      <span class="nav-heading">Projeto ativo</span>
      <ElSelect
        :model-value="store.project"
        aria-label="Trocar projeto"
        placeholder="Selecione um projeto"
        :disabled="!store.projects.length"
        @change="selectProject"
      >
        <template #prefix><Icon name="lucide:folder-open" /></template>
        <ElOption
          v-for="project in store.projects"
          :key="project.id"
          :label="project.name"
          :value="project.slug"
        />
      </ElSelect>
    </div>

    <nav aria-label="Navegação principal">
      <div class="nav-group">
        <p class="nav-heading">Workspace</p>
        <NuxtLink
          v-for="item in items"
          :key="item.path"
          :to="item.path"
          :aria-current="activePath === item.path ? 'page' : undefined"
          :class="{ 'nav-active': activePath === item.path }"
          @click="emit('navigate')"
        >
          <Icon :name="item.icon" /><span>{{ item.label }}</span>
        </NuxtLink>
      </div>
      <div v-if="projectLinks.length" class="nav-group project-nav">
        <p class="nav-heading">Seu projeto</p>
        <NuxtLink
          v-for="item in projectLinks"
          :key="item.path"
          :to="item.path"
          :aria-current="activePath === item.path ? 'page' : undefined"
          :class="{ 'nav-active': activePath === item.path }"
          @click="emit('navigate')"
        >
          <Icon :name="item.icon" /><span>{{ item.label }}</span>
        </NuxtLink>
      </div>
    </nav>

    <div class="sidebar-foot">
      <span class="sidebar-foot-icon"><Icon name="lucide:flask-conical" /></span>
      <div><strong>Espaço de demonstração</strong><span>Explore. Valide. Experimente.</span></div>
      <span class="demo-dot" aria-hidden="true"></span>
    </div>
  </div>
</template>
