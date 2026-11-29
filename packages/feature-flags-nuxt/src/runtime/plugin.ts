import { defineNuxtPlugin, useRequestFetch, useRuntimeConfig, useState } from 'nuxt/app'
import { createFeatureFlags } from '@feature-control/vue'
import type { EvaluationResult, FeatureFlagsOptions } from '@feature-control/core'
import { toRaw } from 'vue'

export default defineNuxtPlugin(async (nuxtApp) => {
  const options = useRuntimeConfig().public.featureFlags as Omit<FeatureFlagsOptions, 'apiUrl'>
  const initial = useState<EvaluationResult | null>('feature-control:initial', () => null)
  if (import.meta.server && options.project && options.environment) {
    try {
      initial.value = await useRequestFetch()<EvaluationResult>('/__feature-control/api/v1/evaluate', {
        method: 'POST',
        body: { project: options.project, environment: options.environment, context: options.context ?? {} },
        signal: AbortSignal.timeout(options.requestTimeout ?? 3000),
      })
    } catch { initial.value = null }
  }
  const plugin = createFeatureFlags({
    ...options,
    apiUrl: '/__feature-control',
    // The core clones the evaluation result, so pass the object behind Vue's proxy.
    initialEvaluation: initial.value ? toRaw(initial.value) : undefined,
  }, { start: false })
  nuxtApp.vueApp.use(plugin)
  if (import.meta.client) nuxtApp.hook('app:mounted', () => { if (options.project && options.environment) plugin.client.start() })
  return { provide: { featureFlags: plugin.client } }
})
