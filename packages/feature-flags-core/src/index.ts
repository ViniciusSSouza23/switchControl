import { isJson } from '@feature-control/shared-types'
import type { EvaluationContext, EvaluationResult, Json } from '@feature-control/shared-types'

export type { EvaluationContext, EvaluationResult, Json }
export type Source = 'api' | 'cache' | 'fallback'
export interface Snapshot {
  readonly initialized: boolean
  readonly loading: boolean
  readonly connection: 'idle' | 'online' | 'offline'
  readonly source: Source
  readonly revision: number | null
  readonly flags: Readonly<Record<string, Json>>
  readonly lastSync: number | null
  readonly duration: number | null
}
export interface CacheStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}
export interface FeatureFlagsOptions {
  apiUrl: string
  project: string
  environment: string
  clientKey?: string
  context?: EvaluationContext
  refreshInterval?: number
  requestTimeout?: number
  cacheTtl?: number
  retries?: number
  storage?: CacheStorage
  fetch?: typeof fetch
  initialEvaluation?: EvaluationResult
}

type Entry = { result: EvaluationResult; savedAt: number }
const empty = Object.freeze({})
const initial: Snapshot = Object.freeze({
  initialized: false, loading: false, connection: 'idle', source: 'fallback', revision: null,
  flags: empty, lastSync: null, duration: null,
})

function freezeJson<T extends Json>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeJson)
    Object.freeze(value)
  }
  return value
}

function ordered(value: Json): Json {
  if (Array.isArray(value)) return value.map(ordered)
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, ordered(value[key])]),
  )
  return value
}

function canonical(context: EvaluationContext): string {
  return JSON.stringify(ordered(Object.fromEntries(Object.entries(context).filter((entry): entry is [string, Json] => isJson(entry[1])))))
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

export function createFeatureFlagsClient(options: FeatureFlagsOptions) {
  const apiUrl = options.apiUrl.replace(/\/$/, '')
  const ttl = Math.max(0, options.cacheTtl ?? 300_000)
  const interval = Math.max(0, options.refreshInterval ?? 10_000)
  const timeout = Math.max(1, options.requestTimeout ?? 3_000)
  const retries = Math.max(0, Math.floor(options.retries ?? 2))
  const listeners = new Set<(snapshot: Snapshot) => void>()
  const waiters = new Set<() => void>()
  let context = canonical(options.context ?? {})
  let snapshot = initial
  let memory: Entry | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let expiration: ReturnType<typeof setTimeout> | undefined
  let current: { controller: AbortController; promise: Promise<Snapshot> } | undefined
  let started = false
  let destroyed = false

  function cacheKey() {
    return 'feature-control:' + JSON.stringify([apiUrl, options.project, options.environment, options.clientKey, context])
  }

  function valid(input: unknown): input is EvaluationResult {
    if (!input || typeof input !== 'object') return false
    const value = input as Partial<EvaluationResult>
    return value.project === options.project && value.environment === options.environment &&
      Number.isSafeInteger(value.revision) && Number(value.revision) >= 0 &&
      !!value.flags && !Array.isArray(value.flags) && typeof value.flags === 'object' && isJson(value.flags)
  }

  function publish(patch: Partial<Snapshot>) {
    snapshot = Object.freeze({ ...snapshot, ...patch })
    for (const listener of listeners) {
      try { listener(snapshot) } catch { /* A consumer listener cannot affect polling. */ }
    }
    if (snapshot.initialized) for (const ready of waiters) ready()
  }

  function fresh(entry: Entry | undefined): entry is Entry {
    return !!entry && Number.isFinite(entry.savedAt) && entry.savedAt <= Date.now() && Date.now() - entry.savedAt < ttl
  }

  function read(): Entry | undefined {
    if (fresh(memory)) return memory
    try {
      const raw = options.storage?.getItem(cacheKey())
      const entry = raw ? JSON.parse(raw) as Entry : undefined
      if (fresh(entry) && valid(entry.result)) return entry
    } catch { /* Persistent cache is optional. */ }
    return undefined
  }

  function display(entry: Entry | undefined, source: Source, patch: Partial<Snapshot> = {}) {
    clearTimeout(expiration)
    publish({
      source: entry ? source : 'fallback', revision: entry?.result.revision ?? null,
      flags: entry ? freezeJson(entry.result.flags) : empty,
      lastSync: entry?.savedAt ?? snapshot.lastSync, ...patch,
    })
    if (entry && source === 'cache') {
      expiration = setTimeout(() => display(read(), 'cache'), Math.max(1, ttl - (Date.now() - entry.savedAt)))
    }
  }

  if (valid(options.initialEvaluation)) {
    memory = { result: structuredClone(options.initialEvaluation), savedAt: Date.now() }
    display(memory, 'api', { initialized: true })
  } else {
    const entry = read()
    if (entry) display(entry, 'cache', { initialized: true })
  }

  function schedule() {
    clearTimeout(timer)
    if (started && !destroyed && interval) timer = setTimeout(() => { void refresh() }, interval)
  }

  async function request(controller: AbortController, body: string): Promise<EvaluationResult> {
    for (let attempt = 0; ; attempt++) {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)])
      let retry = true
      try {
        const response = await (options.fetch ?? globalThis.fetch)(apiUrl + '/api/v1/evaluate', {
          method: 'POST', signal, credentials: 'omit', body,
          headers: { 'content-type': 'application/json', ...(options.clientKey ? { 'x-client-key': options.clientKey } : {}) },
        })
        if (!response.ok) {
          retry = response.status === 429 || response.status >= 500
          throw new Error('Evaluation HTTP ' + response.status)
        }
        const result: unknown = await response.json()
        if (!valid(result)) {
          retry = false
          throw new Error('Invalid evaluation response')
        }
        return result
      } catch (error) {
        if (controller.signal.aborted || attempt >= retries || !retry) throw error
        await delay(Math.min(250 * 2 ** attempt, 4000), controller.signal)
      }
    }
  }

  function refresh(): Promise<Snapshot> {
    if (destroyed) return Promise.resolve(snapshot)
    if (current) return current.promise
    clearTimeout(timer)
    const controller = new AbortController()
    const key = cacheKey()
    const body = JSON.stringify({ project: options.project, environment: options.environment, context: JSON.parse(context) })
    const start = Date.now()
    const promise = Promise.resolve().then(async () => {
      if (controller.signal.aborted) return snapshot
      publish({ loading: true })
      try {
        const result = await request(controller, body)
        if (controller.signal.aborted || destroyed) return snapshot
        memory = { result, savedAt: Date.now() }
        try { options.storage?.setItem(key, JSON.stringify(memory)) } catch { /* Cache quota or storage access may fail. */ }
        display(memory, 'api', { initialized: true, loading: false, connection: 'online', duration: Date.now() - start })
      } catch {
        if (!controller.signal.aborted && !destroyed) {
          display(read(), 'cache', { initialized: true, loading: false, connection: 'offline', duration: Date.now() - start })
        }
      } finally {
        if (current?.controller === controller) {
          current = undefined
          schedule()
        }
      }
      return snapshot
    })
    current = { controller, promise }
    return promise
  }

  function get<T extends Json>(key: string, fallback: T): T {
    const value = Object.hasOwn(snapshot.flags, key) ? snapshot.flags[key] : undefined
    if (value === undefined) return fallback
    if (fallback === null || (typeof value === typeof fallback &&
      (typeof fallback !== 'object' || (value !== null && Array.isArray(value) === Array.isArray(fallback))))) return value as T
    return fallback
  }

  return {
    getSnapshot: () => snapshot,
    get,
    getBoolean: (key: string, fallback = false) => get<boolean>(key, fallback),
    getString: (key: string, fallback = '') => get<string>(key, fallback),
    getNumber: (key: string, fallback = 0) => get<number>(key, fallback),
    getObject: <T extends { [key: string]: Json } | Json[]>(key: string, fallback: T) => get(key, fallback),
    refresh,
    start() {
      if (!started && !destroyed) {
        started = true
        void refresh()
      }
    },
    setContext(input: EvaluationContext) {
      if (destroyed) return
      const next = canonical(input)
      if (context === next) return
      const syncing = !!current || started
      current?.controller.abort()
      current = undefined
      context = next
      memory = undefined
      display(read(), 'cache', { lastSync: null, loading: false, connection: 'idle', duration: null })
      if (syncing) void refresh()
    },
    subscribe(listener: (value: Snapshot) => void) {
      if (destroyed) return () => {}
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    waitForInitialization(ms = timeout): Promise<boolean> {
      if (snapshot.initialized || destroyed) return Promise.resolve(snapshot.initialized)
      return new Promise((resolve) => {
        function finish() {
          clearTimeout(deadline)
          waiters.delete(finish)
          resolve(snapshot.initialized)
        }
        const deadline = setTimeout(finish, ms)
        waiters.add(finish)
      })
    },
    destroy() {
      destroyed = true
      current?.controller.abort()
      current = undefined
      clearTimeout(timer)
      clearTimeout(expiration)
      listeners.clear()
      for (const finish of waiters) finish()
    },
  }
}

export type FeatureFlagsClient = ReturnType<typeof createFeatureFlagsClient>
