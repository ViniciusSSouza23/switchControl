import type { CurrentUser, Page, Project } from '@feature-control/shared-types'
import { api } from '~/services/api'

export const usePlatform = defineStore('platform', () => {
  const user = ref<CurrentUser | null>(null)
  const initialized = ref(false)
  const projects = ref<Project[]>([])
  const project = ref('')
  const environment = ref('UAT3')
  const notice = ref<{ text: string; error: boolean }>()
  const selected = computed(() => projects.value.find((item) => item.slug === project.value))
  let hide: ReturnType<typeof setTimeout> | undefined

  watch(() => user.value?.role, (role) => {
    environment.value = role === 'developer' ? 'ST1' : 'UAT3'
  })

  async function session() {
    try { user.value = await api<CurrentUser>('/auth/me') }
    catch { user.value = null }
    finally { initialized.value = true }
  }
  async function loadProjects() {
    const first = await api<Page<Project>>('/projects', { query: { limit: 100 } })
    projects.value = first.items
    for (let page = 2; (page - 1) * first.limit < first.total; page++) {
      const next = await api<Page<Project>>('/projects', { query: { page, limit: first.limit } })
      projects.value.push(...next.items)
    }
    if (!selected.value) project.value = projects.value.find((item) => item.slug === 'ecommerce')?.slug ?? projects.value[0]?.slug ?? ''
  }
  function notify(text: string, error = false) {
    clearTimeout(hide)
    notice.value = { text, error }
    hide = setTimeout(() => { notice.value = undefined }, 6500)
  }
  return { user, initialized, projects, project, selected, environment, notice, session, loadProjects, notify }
})
