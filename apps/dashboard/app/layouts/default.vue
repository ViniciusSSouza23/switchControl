<script setup lang="ts">
import { canOpenPage, homePath, roleLabels } from '~/services/access'
import { api, errorMessage } from '~/services/api'

const store = usePlatform()
const route = useRoute()
const mode = useColorMode()
const menuOpen = ref(false)
const sidebar = useTemplateRef<HTMLDialogElement>('sidebar')
const navigation = [
  { label: 'Visão geral', icon: 'lucide:layout-dashboard', path: '/dashboard' },
  { label: 'Projetos', icon: 'lucide:folder-kanban', path: '/projects' },
  { label: 'Auditoria', icon: 'lucide:scroll-text', path: '/audit' },
  { label: 'Usuários', icon: 'lucide:users', path: '/users' },
  { label: 'Configurações', icon: 'lucide:settings', path: '/settings' },
]
const items = computed(() => navigation.filter(({ path }) => canOpenPage(store.user, path)))
const projectLinks = computed(() => {
  if (!store.project) return []
  const base = '/projects/' + store.project
  return [
    { path: base + '/flags', label: 'Feature flags', icon: 'lucide:flag' },
    { path: base + '/environments', label: 'Ambientes', icon: 'lucide:layers' },
    { path: base + '/compare', label: 'Comparar', icon: 'lucide:columns-3' },
  ]
})
const activeLink = computed(() =>
  [...projectLinks.value, ...items.value].find(
    ({ path }) => route.path === path || route.path.startsWith(path + '/'),
  ),
)
const initials = computed(() =>
  store.user?.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join(''),
)

function openMenu() {
  if (!sidebar.value) return
  sidebar.value.showModal()
  menuOpen.value = true
}

function closeMenu() {
  sidebar.value?.close()
}

watch(() => route.path, closeMenu)

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' })
    store.user = null
    await navigateTo('/login')
    clearNuxtData()
  } catch (error) {
    store.notify(errorMessage(error), true)
  }
}
onMounted(() => {
  void store.loadProjects().catch((error) => store.notify(errorMessage(error), true))
})
</script>

<template>
  <div class="workspace">
    <a class="skip-link" href="#main-content">Ir para o conteúdo</a>
    <dialog
      id="sidebar"
      ref="sidebar"
      class="sidebar"
      aria-label="Menu principal"
      @click.self="closeMenu"
      @close="menuOpen = false"
    >
      <div class="sidebar-content">
        <div class="sidebar-top">
          <NuxtLink
            class="brand-link"
            :to="homePath(store.user)"
            aria-label="Página inicial do Switch Control"
            @click="closeMenu"
          >
            <WorkspaceBrand />
          </NuxtLink>
          <ElButton
            class="icon-button menu-close"
            title="Fechar menu"
            aria-label="Fechar menu"
            autofocus
            @click="closeMenu"
          >
            <Icon name="lucide:x" />
          </ElButton>
        </div>
        <nav aria-label="Navegação principal">
          <div class="nav-group">
            <p class="nav-heading">Plataforma</p>
            <NuxtLink
              v-for="item in items"
              :key="item.path"
              :to="item.path"
              :title="item.label"
              :aria-label="item.label"
              :class="{ 'nav-active': activeLink?.path === item.path }"
              @click="closeMenu"
            >
              <Icon :name="item.icon" /><span>{{ item.label }}</span>
            </NuxtLink>
          </div>
          <div v-if="projectLinks.length" class="nav-group project-nav">
            <p class="nav-heading">Projeto selecionado</p>
            <NuxtLink
              v-for="item in projectLinks"
              :key="item.path"
              :to="item.path"
              :title="item.label"
              :aria-label="item.label"
              :class="{ 'nav-active': activeLink?.path === item.path }"
              @click="closeMenu"
            >
              <Icon :name="item.icon" /><span>{{ item.label }}</span>
            </NuxtLink>
          </div>
        </nav>
        <div class="sidebar-foot" title="Ambiente de demonstração">
          <Icon name="lucide:flask-conical" aria-hidden="true" /><span>Ambiente de demonstração</span>
        </div>
      </div>
    </dialog>
    <div class="workspace-main">
      <header class="bar">
        <div class="bar-start">
          <ElButton
            class="icon-button"
            title="Abrir menu"
            aria-label="Abrir menu"
            aria-haspopup="dialog"
            :aria-expanded="menuOpen"
            aria-controls="sidebar"
            @click="openMenu"
          >
            <Icon name="lucide:menu" />
          </ElButton>
          <div class="breadcrumb">
            <span>Switch Control</span><Icon name="lucide:chevron-right" /><strong>{{
              activeLink?.label ?? 'Projeto'
            }}</strong>
          </div>
        </div>
        <div class="bar-controls">
          <ElButton
            class="icon-button"
            aria-label="Alternar tema"
            title="Alternar tema"
            @click="mode.preference = mode.value === 'dark' ? 'light' : 'dark'"
          >
            <Icon :name="mode.value === 'dark' ? 'lucide:sun' : 'lucide:moon'" />
          </ElButton>
          <div v-if="store.user" class="user" :title="store.user.name + ' · ' + roleLabels[store.user.role]">
            <span class="avatar" aria-hidden="true">{{ initials }}</span>
            <span class="user-details">
              <strong>{{ store.user.name }}</strong>
              <small v-if="store.user.name !== roleLabels[store.user.role]">{{ roleLabels[store.user.role] }}</small>
            </span>
          </div>
          <ElButton class="icon-button" title="Sair" aria-label="Sair" @click="logout">
            <Icon name="lucide:log-out" />
          </ElButton>
        </div>
      </header>
      <main id="main-content" class="content" tabindex="-1"><slot /></main>
      <div
        v-if="store.notice"
        :role="store.notice.error ? 'alert' : 'status'"
        class="toast"
        :class="{ error: store.notice.error }"
      >
        {{ store.notice.text }}
      </div>
    </div>
  </div>
</template>
