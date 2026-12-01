import dotenv from 'dotenv'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

for (const name of ['.env.local', '.env']) {
  const candidate = fileURLToPath(new URL('../../../' + name, import.meta.url))
  if (existsSync(candidate)) dotenv.config({ path: candidate, quiet: true })
}

export const settings = {
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
  transactionTimeoutMs: Number(process.env.DATABASE_TRANSACTION_TIMEOUT_MS || 30000),
  port: Number(process.env.API_PORT || 4100),
  host: process.env.API_HOST || '127.0.0.1',
  origins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000').split(',').map((origin) => origin.trim()),
  secureCookie: process.env.SECURE_COOKIE === 'true',
}
