import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import { spawnSync } from 'node:child_process'
import dotenv from 'dotenv'

const envPath = fileURLToPath(new URL('../../../.env', import.meta.url))
if (existsSync(envPath)) dotenv.config({ path: envPath, quiet: true })
process.env.DATABASE_URL ||= 'file:./dev.db'

function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const prisma = fileURLToPath(import.meta.resolve('prisma/build/index.js'))
run([prisma, 'generate'])
// Prisma uses info-level engine messages to detect a missing SQLite database.
// https://github.com/prisma/orm/issues/29355
run([prisma, 'migrate', 'deploy'], { ...process.env, RUST_LOG: 'info' })
run(['--import', 'tsx', 'prisma/seed.ts'])
