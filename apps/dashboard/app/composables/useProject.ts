import type { Project } from '@feature-control/shared-types'
import { api } from '~/services/api'

export function useProject() {
  const route = useRoute()
  const store = usePlatform()
  const slug = computed(() => String(route.params.project))
  const request = useAsyncData(() => 'project:' + slug.value, () => api<Project>('/projects/' + slug.value))
  watch(request.data, (project) => {
    if (!project) return
    store.project = project.slug
    if (!project.environments.some(({ code }) => code === store.environment)) {
      store.environment = project.environments[0]?.code ?? ''
    }
  }, { immediate: true })
  return { ...request, slug }
}
