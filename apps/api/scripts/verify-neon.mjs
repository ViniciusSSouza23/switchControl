import assert from 'node:assert/strict'
import console from 'node:console'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import process from 'node:process'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath, URL } from 'node:url'
import { isPostgres } from './prisma.mjs'
import { PrismaClient } from '../generated/postgresql/index.js'

assert.ok(isPostgres, 'Configure o Neon com neon login e neon deploy antes de executar test:neon.')

const root = fileURLToPath(new URL('../../../', import.meta.url))
const { fetch, AbortSignal } = globalThis
const database = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
const children = new Set()
const logs = []
let apiProcess, projectId, cookie = ''

async function freePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

const apiPort = await freePort()
const dashboardPort = await freePort()
const api = 'http://127.0.0.1:' + apiPort
const dashboard = 'http://127.0.0.1:' + dashboardPort
const env = {
  ...process.env, API_HOST: '127.0.0.1', API_PORT: String(apiPort),
  NITRO_HOST: '127.0.0.1', NITRO_PORT: String(dashboardPort),
  NUXT_API_URL: api, CORS_ORIGINS: dashboard, SECURE_COOKIE: 'false',
  SESSION_SECRET: randomBytes(32).toString('hex'),
}

function start(entry) {
  const child = spawn(process.execPath, [entry], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  child.on('error', (error) => logs.push(error.message))
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => logs.push(String(data)))
  return child
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  children.delete(child)
}

async function ready(url, child) {
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    assert.ok(child.exitCode === null, 'O servidor terminou antes de ficar disponível.')
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(5000) })).ok) return
    } catch { /* The process or database may still be starting. */ }
    await setTimeout(300)
  }
  throw new Error('Tempo excedido aguardando ' + url)
}

async function request(path, method = 'GET', body, headers = {}, expectedStatus) {
  const response = await fetch(dashboard + '/api/v1' + path, {
    method, headers: { origin: dashboard, cookie, 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000),
  })
  const text = await response.text()
  assert.ok(expectedStatus === undefined ? response.ok : response.status === expectedStatus,
    method + ' ' + path + ': HTTP ' + response.status + ' ' + text)
  return { response, data: text ? JSON.parse(text) : null }
}

try {
  const [server] = await database.$queryRaw`SELECT version() AS version`
  assert.match(server.version, /PostgreSQL/)
  console.log('PASS: banco Neon conectado — ' + server.version)

  apiProcess = start('apps/api/dist/server.mjs')
  await ready(api + '/ready', apiProcess)
  const dashboardProcess = start('apps/dashboard/.output/server/index.mjs')
  await ready(dashboard + '/login', dashboardProcess)
  console.log('PASS: API e dashboard iniciados a partir do build')

  const login = await request('/auth/login', 'POST', {
    username: process.env.FEATURE_CONTROL_ADMIN_USER || 'admin', password: process.env.DEMO_PASSWORD || 'demo-flags',
  })
  cookie = login.response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
  assert.ok(cookie, 'O proxy do dashboard não retornou o cookie de sessão.')
  assert.equal((await request('/auth/me')).data.role, 'administrator')
  console.log('PASS: login e cookie de sessão pelo proxy do dashboard')

  const slug = 'neon-check-' + randomBytes(6).toString('hex')
  const change = { reason: 'Verificação automática da integração Neon' }
  const project = (await request('/projects', 'POST', { name: 'Verificação Neon', slug, ...change })).data
  projectId = project.id
  const flagInput = {
    key: 'neon-persistence', name: 'Persistência Neon', type: 'boolean', category: 'release', defaultValue: false, ...change,
  }
  const flagPath = '/projects/' + projectId + '/flags'
  const flag = (await request(flagPath, 'POST', flagInput)).data
  await request(flagPath, 'POST', flagInput, {}, 409)
  console.log('PASS: chave duplicada retorna HTTP 409 no PostgreSQL')
  const keys = (await request('/projects/' + projectId + '/client-keys')).data
  const key = keys.find((item) => item.environmentCode === 'UAT3')
  assert.ok(key)
  const evaluate = async () => (await request('/evaluate', 'POST', { project: slug, environment: 'UAT3' }, {
    'x-client-key': key.publicKey,
  })).data.flags['neon-persistence']
  assert.equal(await evaluate(), false)
  await request('/flags/' + flag.id + '/environments/UAT3', 'PATCH', { enabled: true, ...change })
  assert.equal(await evaluate(), true)
  const stored = await database.featureFlagConfiguration.findUniqueOrThrow({
    where: { flagId_environmentCode: { flagId: flag.id, environmentCode: 'UAT3' } },
  })
  assert.equal(stored.enabled, true)
  console.log('PASS: criar projeto, criar flag, ativar e avaliar; gravação confirmada no PostgreSQL')

  await stop(apiProcess)
  apiProcess = start('apps/api/dist/server.mjs')
  await ready(api + '/ready', apiProcess)
  assert.equal(await evaluate(), true)
  console.log('PASS: flag preservada após reiniciar a API')
} catch (error) {
  let output = logs.join('')
  for (const value of [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED, process.env.DEMO_PASSWORD]) {
    if (value) output = output.replaceAll(value, '[REDACTED]')
  }
  if (output) console.error(output.slice(-12000))
  console.error(error.message)
  process.exitCode = 1
} finally {
  try {
    if (projectId) {
      await request('/projects/' + projectId, 'DELETE', { reason: 'Encerrar verificação automática Neon', confirmProduction: true })
      console.log('PASS: projeto exclusivo da verificação arquivado')
    }
  } catch (error) {
    console.error('Não foi possível arquivar o projeto de verificação: ' + error.message)
    process.exitCode = 1
  }
  await Promise.all([...children].map(stop))
  await database.$disconnect()
}
