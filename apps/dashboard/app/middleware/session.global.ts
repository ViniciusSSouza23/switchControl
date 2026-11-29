import { canOpenPage, homePath } from '~/services/access'

export default defineNuxtRouteMiddleware(async (to) => {
  const store = usePlatform()
  const path = to.matched.at(-1)?.path ?? to.path
  if (!store.initialized) await store.session()
  if (!store.user && path !== '/login') return navigateTo('/login')
  if (store.user && (path === '/login' || !canOpenPage(store.user, path))) {
    return navigateTo(homePath(store.user), { replace: true })
  }
})
