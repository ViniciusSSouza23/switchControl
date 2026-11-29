import { addImports, addPlugin, addServerHandler, createResolver, defineNuxtModule } from '@nuxt/kit'
import type { FeatureFlagsOptions } from '@feature-control/core'

export interface ModuleOptions {
  project: string
  environment: string
  apiUrl: string
  clientKey: string
  refreshInterval: number
  requestTimeout: number
  context: FeatureFlagsOptions['context']
  keys: string[]
}

export default defineNuxtModule<ModuleOptions>({
  meta: { name: '@feature-control/nuxt', configKey: 'featureFlags', compatibility: { nuxt: '^4.0.0' } },
  defaults: {
    project: '', environment: '', apiUrl: 'http://127.0.0.1:4100', clientKey: '',
    refreshInterval: 10_000, requestTimeout: 3_000, context: {}, keys: [],
  },
  setup(options, nuxt) {
    const resolver = createResolver(import.meta.url)
    nuxt.options.runtimeConfig.featureFlags = {
      apiUrl: options.apiUrl, clientKey: options.clientKey, keys: options.keys,
    }
    nuxt.options.runtimeConfig.public.featureFlags = {
      project: options.project, environment: options.environment,
      context: options.context ?? {}, refreshInterval: options.refreshInterval, requestTimeout: options.requestTimeout,
    }
    addServerHandler({ route: '/__feature-control/api/v1/evaluate', method: 'post', handler: resolver.resolve('runtime/server/evaluate') })
    addPlugin(resolver.resolve('runtime/plugin'))
    addImports([
      { name: 'useFeatureFlag', from: '@feature-control/vue' },
      { name: 'useFeatureFlags', from: '@feature-control/vue' },
    ])
  },
})
