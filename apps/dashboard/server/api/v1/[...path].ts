export default defineEventHandler((event) => {
  const { apiUrl } = useRuntimeConfig(event)
  const target = new URL(getRequestURL(event).pathname + getRequestURL(event).search, apiUrl)
  return proxyRequest(event, target.toString())
})
