import { createError, defineEventHandler, readBody, setResponseHeader } from 'h3'
import { useRuntimeConfig } from '#imports'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const { project, environment, requestTimeout } = config.public.featureFlags
  const { apiUrl, clientKey, keys } = config.featureFlags
  const payload = await readBody<{ project?: string; environment?: string; context?: Record<string, unknown> }>(event)
  if (!project || !environment || !clientKey) throw createError({ statusCode: 503, statusMessage: 'Feature Flags not configured' })
  if (payload?.project !== project || payload?.environment !== environment) throw createError({ statusCode: 403 })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    return await $fetch(apiUrl.replace(/\/$/, '') + '/api/v1/evaluate', {
      method: 'POST', body: { project, environment, context: payload.context ?? {}, keys: keys.length ? keys : undefined },
      headers: { 'x-client-key': clientKey },
      signal: AbortSignal.timeout(requestTimeout),
      retry: 0,
    })
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Feature Flags unavailable' })
  }
})
