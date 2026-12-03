import type { Json } from '@feature-control/shared-types'

const sensitive = /^(password|passwordhash|senha|token|tokens|accesstoken|refreshtoken|idtoken|sessiontoken|secret|clientsecret|sessionsecret|credential|credentials|authorization|apikey|privatekey|accesskey|accesskeyid|secretaccesskey|passphrase)$/

export function auditSnapshot(value: unknown): Json {
  function redact(entry: Json): Json {
    if (Array.isArray(entry)) return entry.map(redact)
    if (entry && typeof entry === 'object') {
      return Object.fromEntries(Object.entries(entry).map(([key, value]) => [
        key, sensitive.test(key.toLowerCase().replace(/[-_]/g, '')) ? '[REDACTED]' : redact(value),
      ]))
    }
    return entry
  }
  return redact(JSON.parse(JSON.stringify(value)) as Json)
}
