import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { URL } from 'node:url'
import { generateClients, isPostgres, runPrisma, schema } from './prisma.mjs'

if (isPostgres && new URL(process.env.DATABASE_URL_UNPOOLED).hostname.includes('-pooler.')) {
  throw new Error('Use a conexão direta do Neon em DATABASE_URL_UNPOOLED para aplicar migrations.')
}

generateClients()
runPrisma(['migrate', 'deploy', '--schema', schema])
const result = spawnSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], { stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
