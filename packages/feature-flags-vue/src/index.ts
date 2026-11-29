import { computed, defineComponent, inject, shallowRef } from 'vue'
import type { App, InjectionKey, ShallowRef } from 'vue'
import { createFeatureFlagsClient } from '@feature-control/core'
import type { FeatureFlagsClient, FeatureFlagsOptions, Json, Snapshot } from '@feature-control/core'

const flagsKey: InjectionKey<{ client: FeatureFlagsClient; snapshot: ShallowRef<Snapshot> }> =
  Symbol.for('@feature-control/vue')

export function createFeatureFlags(options: FeatureFlagsOptions | FeatureFlagsClient, { start = true } = {}) {
  const ownsClient = !('getSnapshot' in options)
  const client = 'getSnapshot' in options ? options : createFeatureFlagsClient(options)
  return {
    client,
    install(app: App) {
      const snapshot = shallowRef(client.getSnapshot())
      const unsubscribe = client.subscribe((next) => { snapshot.value = next })
      app.provide(flagsKey, { client, snapshot })
      app.component('FeatureFlag', FeatureFlag)
      app.onUnmount(() => {
        unsubscribe()
        if (ownsClient) client.destroy()
      })
      if (start) client.start()
    },
  }
}

export function useFeatureFlags() {
  const flags = inject(flagsKey, undefined)
  if (!flags) throw new Error('Instale o plugin de feature flags na aplicação Vue.')
  return flags
}

export function useFeatureFlag<T extends Json>(name: string | (() => string), fallback: T | (() => T)) {
  const { client, snapshot } = useFeatureFlags()
  return computed(() => {
    // Reading the snapshot tracks SDK updates within Vue.
    void snapshot.value
    return client.get(typeof name === 'function' ? name() : name, typeof fallback === 'function' ? fallback() : fallback)
  })
}

export const FeatureFlag = defineComponent({
  name: 'FeatureFlag',
  props: { name: { type: String, required: true }, defaultValue: { type: Boolean, default: false } },
  setup(props, { slots }) {
    const enabled = useFeatureFlag(() => props.name, () => props.defaultValue)
    return () => enabled.value ? slots.default?.() : slots.fallback?.()
  },
})

export { createFeatureFlagsClient }
export type { FeatureFlagsClient, FeatureFlagsOptions, Json, Snapshot }
