import dotenv from 'dotenv'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

for (const candidate of [resolve('../../.env'), resolve('.env')]) {
  if (existsSync(candidate)) dotenv.config({ path: candidate, quiet: true })
}

export const settings = {
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
  port: Number(process.env.API_PORT || 4100),
  host: process.env.API_HOST || '127.0.0.1',
  origins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000').split(',').map((origin) => origin.trim()),
  secureCookie: process.env.SECURE_COOKIE === 'true',
}
