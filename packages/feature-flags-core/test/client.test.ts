import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFeatureFlagsClient } from '../src'
const scope = { project: 'ecommerce', environment: 'UAT3' }
const settings = { ...scope, apiUrl: 'https://flags.invalid', retries: 0 }
const response = (flags: Record<string, unknown>) => Response.json({ ...scope, revision: 2, flags })
const storage = () => {
  const data = new Map<string, string>()
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
}

describe('SDK Core', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('deduplica requisições e valida valores tipados', async () => {
    const fetch = vi.fn(async () => response({ enabled: true, number: 'wrong', color: 'azul', config: { plan: 'A' }, list: [4] }))
    const client = createFeatureFlagsClient({ ...settings, fetch })
    const first = client.refresh()
    expect(client.refresh()).toBe(first)
    await first
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(client.getBoolean('enabled')).toBe(true)
    expect(client.getNumber('number', 5)).toBe(5)
    expect(client.getString('color')).toBe('azul')
    expect(client.getObject('config', {})).toEqual({ plan: 'A' })
    expect(client.getObject('list', [])).toEqual([4])
    expect(Object.isFrozen(client.getSnapshot().flags.config)).toBe(true)
    client.destroy()
  })

  it('recupera cache, expira valores e reavalia ao restabelecer a conexão', async () => {
    const cache = storage()
    const config = { ...settings, storage: cache, cacheTtl: 1000 }
    const first = createFeatureFlagsClient({ ...config, fetch: async () => response({ enabled: true }) })
    await first.refresh()
    first.destroy()
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({ enabled: true }))
    const second = createFeatureFlagsClient({ ...config, fetch })
    expect(second.getSnapshot().source).toBe('cache')
    await second.refresh()
    expect(second.getSnapshot().connection).toBe('offline')
    expect(second.getBoolean('enabled')).toBe(true)
    await vi.advanceTimersByTimeAsync(1001)
    expect(second.getSnapshot().source).toBe('fallback')
    expect(second.getBoolean('enabled')).toBe(false)
    await second.refresh()
    expect(second.getBoolean('enabled')).toBe(true)
    expect(second.getSnapshot().connection).toBe('online')
    second.destroy()
  })

  it('isola contexto e ambiente e descarta respostas canceladas', async () => {
    const cache = storage()
    let finish: (value: Response) => void = () => undefined
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response({ enabled: true }))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
      .mockResolvedValueOnce(response({ enabled: false }))
    const client = createFeatureFlagsClient({ ...settings, fetch, storage: cache, context: { anonymousId: 'a' } })
    await client.refresh()
    const pending = client.refresh()
    await Promise.resolve()
    client.setContext({ anonymousId: 'b' })
    expect(client.getBoolean('enabled')).toBe(false)
    await client.refresh()
    finish(response({ enabled: true }))
    await pending
    expect(client.getBoolean('enabled')).toBe(false)
    const other = createFeatureFlagsClient({ ...settings, environment: 'ST1', storage: cache, context: { anonymousId: 'a' } })
    expect(other.getSnapshot().source).toBe('fallback')
    other.destroy()
    client.destroy()
  })

  it('consulta automaticamente e libera timers e listeners ao destruir', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(response({ enabled: true })).mockResolvedValueOnce(response({ enabled: false }))
    const client = createFeatureFlagsClient({ ...settings, fetch, refreshInterval: 100 })
    const notify = vi.fn()
    client.subscribe(notify)
    const ready = client.waitForInitialization(300)
    client.start()
    await client.refresh()
    expect(await ready).toBe(true)
    expect(client.getBoolean('enabled')).toBe(true)
    await vi.advanceTimersByTimeAsync(100)
    expect(client.getBoolean('enabled')).toBe(false)
    client.destroy()
    await vi.advanceTimersByTimeAsync(1000)
    expect(notify).toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
