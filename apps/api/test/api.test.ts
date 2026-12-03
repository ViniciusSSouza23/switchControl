import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { permissionsForRole } from '@feature-control/shared-types'
import { createFeatureFlagsClient } from '../../../packages/feature-flags-core/src'
import { createApp } from '../src/app'
import { hashPassword } from '../src/providers/auth'

const folder = mkdtempSync(join(tmpdir(), 'feature-control-'))
const filename = join(folder, 'integration.db')
const db = new PrismaClient({ datasourceUrl: 'file:' + filename.replaceAll('\\', '/') })
let app: Awaited<ReturnType<typeof createApp>>
let admin = '', viewer = '', dev = ''

async function login(username: string, password = 'test-password') {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username, password } })
  expect(response.statusCode).toBe(200)
  return String(response.headers['set-cookie']).split(';')[0]
}
function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object, cookie = admin) {
  return app.inject({ method, url: '/api/v1' + path, headers: { cookie }, payload })
}

beforeAll(async () => {
  const sqlite = new DatabaseSync(filename)
  try {
    const migrations = new URL('../prisma/migrations/', import.meta.url)
    const directories = readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    for (const directory of directories.map(({ name }) => name).sort()) {
      sqlite.exec(readFileSync(new URL(directory + '/migration.sql', migrations), 'utf8'))
    }
  } finally { sqlite.close() }

  const accounts = [
    ['admin', 'ADMIN'], ['lead', 'TECH_LEAD'], ['dev', 'DEVELOPER'], ['qa', 'QA'], ['viewer', 'VIEWER'],
  ]
  for (const [, id] of accounts) await db.role.upsert({ where: { id }, create: { id }, update: {} })
  await db.user.createMany({ data: accounts.map(([username, roleId]) => ({
    username, name: username, roleId, passwordHash: hashPassword('test-password'),
    environmentCodes: username === 'qa' ? ['UAT3'] : undefined,
  })) })
  app = await createApp({ db })
  admin = await login('admin')
  viewer = await login('viewer')
  dev = await login('dev')
})

afterAll(async () => {
  await app?.close()
  await db.$disconnect()
  rmSync(folder, { recursive: true })
})

it('persiste mudanças por ambiente, autoriza por perfil, avalia com o SDK e restaura por revisão', async () => {
  const change = { reason: 'Alteração de teste' }
  const created = await request('POST', '/projects', { name: 'Teste', slug: 'teste', ...change })
  expect(created.statusCode, created.body).toBe(201)
  const project = created.json()
  const denied = await request('POST', '/projects', { name: 'Teste dois', slug: 'teste-dois', ...change }, viewer)
  expect(denied.statusCode).toBe(403)
  const flagResponse = await request('POST', '/projects/' + project.id + '/flags', {
    name: 'Pagamento', key: 'bemobi-payment', type: 'boolean', category: 'release', defaultValue: false,
    description: 'Preservar descrição', ...change,
  })
  expect(flagResponse.statusCode, flagResponse.body).toBe(201)
  const flag = flagResponse.json()
  const base = '/flags/' + flag.id
  const updated = await request('PATCH', base, { name: 'Pagamento teste', ...change })
  expect(updated.json().description).toBe('Preservar descrição')
  const key = await db.clientKey.findUniqueOrThrow({
    where: { projectId_environmentCode: { projectId: project.id, environmentCode: 'UAT3' } },
  })
  const fetch: typeof globalThis.fetch = async (input, options) => {
    const result = await app.inject({ method: 'POST', url: new URL(String(input)).pathname,
      headers: options?.headers as Record<string, string>, payload: String(options?.body) })
    return new Response(result.body, { status: result.statusCode })
  }
  const sdk = createFeatureFlagsClient({ apiUrl: 'http://local', project: 'teste', environment: 'UAT3', clientKey: key.publicKey, fetch, retries: 0 })
  await sdk.refresh()
  expect(sdk.getBoolean('bemobi-payment')).toBe(false)
  expect((await request('PATCH', base + '/environments/UAT3', { enabled: true, ...change }, dev)).statusCode).toBe(200)
  await request('PATCH', base + '/environments/UAT3', { enabled: false, ...change }, dev)
  expect((await request('PATCH', base + '/environments/PROD', { enabled: true, ...change })).statusCode).toBe(400)
  const edit = await request('PATCH', base + '/environments/UAT3', { enabled: true, ...change })
  expect(edit.statusCode, edit.body).toBe(200)
  await sdk.refresh()
  expect(sdk.getBoolean('bemobi-payment')).toBe(true)
  expect(sdk.getSnapshot().revision).toBe(edit.json().revision)
  expect(await db.featureFlagConfiguration.count({ where: { flagId: flag.id, enabled: true } })).toBe(1)
  expect((await app.inject({ method: 'POST', url: '/api/v1/evaluate', headers: { 'x-client-key': key.publicKey },
    payload: { project: 'teste', environment: 'ST1' } })).statusCode).toBe(403)
  const history = (await request('GET', base + '/history?environment=UAT3')).json()
  const revision = history.items.at(-1).revision
  const preview = (await request('POST', base + '/rollback/preview', { environment: 'UAT3', revision })).json()
  expect(preview.before.enabled).toBe(true)
  expect(preview.after.enabled).toBe(false)
  const restore = await request('POST', base + '/rollback', { ...change, environment: 'UAT3', revision, expectedRevision: preview.revision })
  expect(restore.statusCode, restore.body).toBe(200)
  expect(restore.json().revision).toBeGreaterThan(preview.revision)
  await sdk.refresh()
  expect(sdk.getBoolean('bemobi-payment', true)).toBe(false)
  const audit = (await request('GET', '/audit?project=teste&environment=UAT3')).json()
  expect(audit.items.slice(0, 2).map(({ operation }: { operation: string }) => operation)).toEqual(['configuration.rollback', 'configuration.updated'])
  sdk.destroy()
})

it('documenta rotas e processa os adapters mockados', async () => {
  const docs = await app.inject('/docs/json')
  expect(docs.statusCode).toBe(200)
  expect(docs.json().paths['/api/v1/evaluate'].post.security).toEqual([{ clientKey: [] }])
  const project = (await request('POST', '/projects', { name: 'Integrações', slug: 'integracoes', reason: 'Teste de integração' })).json()
  const url = '/projects/' + project.id
  const github = await request('POST', url + '/integrations', { provider: 'github', event: 'pr-opened',
    code: "useFeatureFlag('future-checkout', false)", reason: 'Abertura simulada' })
  expect(github.statusCode, github.body).toBe(200)
  const deployed = await request('POST', url + '/integrations', { provider: 'azure-devops', event: 'deployed', environment: 'UAT3',
    version: 'v1.0.0', reason: 'Deployment simulado' })
  expect(deployed.statusCode, deployed.body).toBe(200)
  const events = (await request('GET', url + '/integrations')).json()
  expect(events.deployed).toEqual({ UAT3: 'v1.0.0' })
  expect(events.items.find(({ provider }: { provider: string }) => provider === 'github').unknown).toEqual(['future-checkout'])
})

it('aplica as permissões de catálogo, configuração e relatórios por perfil', async () => {
  const lead = await login('lead')
  const qa = await login('qa')
  const change = { reason: 'Validação de permissões' }
  const created = await request('POST', '/projects', { name: 'Perfis', slug: 'perfis', ...change }, dev)
  expect(created.statusCode, created.body).toBe(201)

  const project = '/projects/perfis'
  const flagInput = { name: 'Pagamento', key: 'pagamento', type: 'boolean', category: 'release', defaultValue: false, ...change }
  const flag = await request('POST', project + '/flags', flagInput, dev)
  expect(flag.statusCode, flag.body).toBe(201)
  expect((await request('POST', project + '/flags', { ...flagInput, key: 'outra-flag' }, qa)).statusCode).toBe(403)

  const development = { code: 'ST4', name: 'Desenvolvimento 4', kind: 'development', ...change }
  const environment = await request('POST', project + '/environments', development, dev)
  expect(environment.statusCode, environment.body).toBe(200)
  expect((await request('POST', project + '/environments', {
    code: 'UAT5', name: 'Homologação 5', kind: 'quality', ...change,
  }, dev)).statusCode).toBe(200)

  const flagPath = '/flags/' + flag.json().id
  const toggle = { enabled: true, ...change }
  const st = flagPath + '/environments/ST1'
  const uat = flagPath + '/environments/UAT3'
  expect((await request('PATCH', st, toggle, dev)).statusCode).toBe(200)
  expect((await request('PATCH', st, { rollout: 50, ...change }, dev)).statusCode).toBe(200)
  expect((await request('PATCH', st, toggle, qa)).statusCode).toBe(403)
  expect((await request('PATCH', uat + '/status', toggle, qa)).statusCode).toBe(200)
  expect((await request('PATCH', flagPath + '/environments/UAT2/status', toggle, qa)).statusCode).toBe(403)
  expect((await request('PATCH', uat, { ...toggle, rollout: 50 }, qa)).statusCode).toBe(403)
  expect((await request('PATCH', uat, { rollout: 50, ...change }, lead)).statusCode).toBe(200)
  expect((await request('PATCH', uat, toggle, viewer)).statusCode).toBe(403)
  expect((await request('GET', flagPath, undefined, viewer)).statusCode).toBe(200)

  expect((await request('GET', flagPath + '/history', undefined, lead)).statusCode).toBe(200)
  expect((await request('GET', flagPath + '/history', undefined, dev)).statusCode).toBe(403)
  expect((await request('GET', '/audit', undefined, lead)).statusCode).toBe(200)
  expect((await request('GET', '/summary', undefined, lead)).statusCode).toBe(200)
  expect((await request('GET', '/summary')).statusCode).toBe(200)
})

it('altera níveis de acesso e registra a mudança na auditoria', async () => {
  const list = await request('GET', '/users?limit=2')
  expect(list.statusCode, list.body).toBe(200)
  expect(list.json()).toMatchObject({ page: 1, limit: 2, total: 5 })
  expect(list.json().items).toHaveLength(2)
  const { items } = (await request('GET', '/users')).json()
  const adminAccount = items.find(({ username }: { username: string }) => username === 'admin')
  const qaAccount = items.find(({ username }: { username: string }) => username === 'qa')
  expect(qaAccount).toEqual({ id: expect.any(String), username: 'qa', name: 'qa', role: 'QA', permissions: permissionsForRole('QA'), environmentCodes: ['UAT3'] })
  const qaCookie = await login('qa')
  const rolePath = '/users/' + qaAccount.id + '/role'
  const change = { role: 'VIEWER', reason: 'Revisão de acessos' }
  expect((await request('GET', '/users', undefined, dev)).statusCode).toBe(403)
  expect((await request('PATCH', rolePath, change, qaCookie)).statusCode).toBe(403)
  expect((await request('PATCH', rolePath, { ...change, role: 'unknown' })).statusCode).toBe(400)
  expect((await request('PATCH', '/users/nao-existe/role', change)).statusCode).toBe(404)
  expect((await request('PATCH', '/users/' + adminAccount.id + '/role', change)).statusCode).toBe(409)

  const updated = await request('PATCH', rolePath, change)
  expect(updated.statusCode, updated.body).toBe(200)
  expect(updated.json()).toEqual({ ...qaAccount, role: 'VIEWER', permissions: permissionsForRole('VIEWER') })
  expect((await request('GET', '/auth/me', undefined, qaCookie)).statusCode).toBe(401)
  expect((await request('PATCH', rolePath, change)).statusCode).toBe(200)

  const audit = (await request('GET', '/audit')).json()
  expect(audit.items.filter(({ operation }: { operation: string }) => operation === 'user.role-changed')).toMatchObject([{
    actor: 'admin', project: null, projectId: null, revision: null, reason: change.reason,
    before: { username: 'qa', role: 'QA' }, after: { username: 'qa', role: 'VIEWER' },
  }])
})

it('permite ao administrador cadastrar uma conta e autenticar com a senha inicial', async () => {
  const account = { username: 'analista-novo', name: 'Analista novo', role: 'QA', permissions: permissionsForRole('QA'), environmentCodes: null }
  const reason = 'Acesso para validar homologação'
  const password = ' Senha de teste 123! '
  const input = { username: ' ' + account.username + ' ', name: account.name, role: account.role, password, reason }
  expect((await request('POST', '/users', input, '')).statusCode).toBe(401)
  expect((await request('POST', '/users', input, dev)).statusCode).toBe(403)
  expect((await request('POST', '/users', { ...input, password: 'curta' })).statusCode).toBe(400)
  expect((await request('POST', '/users', { ...input, role: 'invalid' })).statusCode).toBe(400)

  const attempts = await Promise.all([request('POST', '/users', input), request('POST', '/users', input)])
  expect(attempts.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409])
  const [created] = attempts.filter(({ statusCode }) => statusCode === 201)
  expect(created.json()).toEqual({ ...account, id: expect.any(String) })
  const saved = await db.user.findUniqueOrThrow({ where: { username: account.username } })
  expect(saved.passwordHash).not.toBe(password)

  const session = await login(account.username, password)
  expect((await request('GET', '/auth/me', undefined, session)).json()).toEqual(account)
  expect((await request('GET', '/users', undefined, session)).statusCode).toBe(403)
  const audit = (await request('GET', '/audit')).json()
  const events = audit.items.filter(({ operation }: { operation: string }) => operation === 'user.created')
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ actor: 'admin', project: null, reason, before: null })
  expect(events[0].after).toEqual({ username: account.username, name: account.name, role: account.role })
})

it('altera somente a própria senha e invalida as sessões anteriores da conta', async () => {
  const path = '/auth/password'
  const change = { currentPassword: 'test-password', newPassword: ' Nova senha de teste 42! ' }
  expect((await request('PATCH', path, change, '')).statusCode).toBe(401)
  const incorrect = await request('PATCH', path, { ...change, currentPassword: 'senha-incorreta' }, viewer)
  expect(incorrect.statusCode).toBe(400)
  expect(incorrect.json().message).toBe('Senha atual incorreta')
  expect((await request('PATCH', path, { ...change, newPassword: 'curta' }, viewer)).statusCode).toBe(400)
  expect((await request('PATCH', path, { ...change, newPassword: change.currentPassword }, viewer)).statusCode).toBe(400)
  expect((await request('PATCH', path, { ...change, username: 'admin' }, viewer)).statusCode).toBe(400)

  const attempts = await Promise.all([request('PATCH', path, change, viewer), request('PATCH', path, change, viewer)])
  const successful = attempts.filter(({ statusCode }) => statusCode === 204)
  expect(successful).toHaveLength(1)
  expect(attempts.every(({ statusCode }) => [204, 400, 401, 409].includes(statusCode))).toBe(true)
  expect(successful[0].body).toBe('')
  const renewed = String(successful[0].headers['set-cookie']).split(';')[0]
  expect(renewed).not.toBe(viewer)
  expect((await request('GET', '/auth/me', undefined, viewer)).statusCode).toBe(401)
  expect((await request('GET', '/auth/me', undefined, renewed)).json().username).toBe('viewer')

  const oldLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username: 'viewer', password: change.currentPassword } })
  expect(oldLogin.statusCode).toBe(401)
  await login('viewer', change.newPassword)
  expect((await request('GET', '/auth/me')).statusCode).toBe(200)
  await login('admin', change.currentPassword)
})
