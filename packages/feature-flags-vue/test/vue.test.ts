// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createFeatureFlags, createFeatureFlagsClient, FeatureFlag, useFeatureFlag } from '../src'

it('atualiza dois consumidores Vue com uma única instância', async () => {
  const evaluate = vi.fn(async () => Response.json({ project: 'ecommerce', environment: 'UAT3', revision: 2, flags: { bemobi: true } }))
  const client = createFeatureFlagsClient({ apiUrl: 'https://flags.invalid', project: 'ecommerce', environment: 'UAT3', fetch: evaluate })
  const Component = defineComponent({
    setup() {
      const flag = useFeatureFlag('bemobi', false)
      return () => h('div', [
        h('p', flag.value ? 'Ativo' : 'Desativado'),
        h(FeatureFlag, { name: 'bemobi' }, { default: () => 'Bemobi', fallback: () => 'Legado' }),
      ])
    },
  })
  const first = mount(Component, { global: { plugins: [createFeatureFlags(client, { start: false })] } })
  const second = mount(Component, { global: { plugins: [createFeatureFlags(client, { start: false })] } })
  expect(first.text()).toContain('Legado')
  await client.refresh()
  await nextTick()
  expect(first.text()).toContain('Bemobi')
  expect(second.text()).toContain('Ativo')
  expect(evaluate).toHaveBeenCalledTimes(1)
  first.unmount()
  second.unmount()
  client.destroy()
})
