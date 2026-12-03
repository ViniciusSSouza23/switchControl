import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { roles } from '@feature-control/shared-types'
import type { Role } from '@feature-control/shared-types'
import { createApp } from '../src/app'
import { hashPassword } from '../src/providers/auth'

const folder = mkdtempSync(join(tmpdir(), 'rbac-'))
const filename = join(folder, 'integration.db')
const db = new PrismaClient({ datasourceUrl: 'file:' + filename.replaceAll('\\', '/') })
let app: Awaited<ReturnType<typeof createApp>>
const cookies = {} as Record<Role, string>
const change = { reason: 'Validação RBAC', confirmProduction: true }
const operatorRoles: Role[] = ['ADMIN', 'TECH_LEAD', 'DEVELOPER']

async function login(username: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { username, password: 'test-password' } })
  expect(response.statusCode, response.body).toBe(200)
  return String(response.headers['set-cookie']).split(';')[0]
}
function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object, cookie = cookies.ADMIN) {
  return app.inject({ method, url: '/api/v1' + path, headers: { cookie }, payload })
}
async function fixture(slug: string) {
  const projectResponse = await request('POST', '/projects', { name: 'Projeto ' + slug, slug, ...change })
  expect(projectResponse.statusCode, projectResponse.body).toBe(201)
  const project = projectResponse.json()
  const flagResponse = await request('POST', '/projects/' + project.id + '/flags', {
    key: 'test-flag', name: 'Flag de teste', type: 'boolean', category: 'release', defaultValue: false, ...change,
  })
  expect(flagResponse.statusCode, flagResponse.body).toBe(201)
  return { project, flag: flagResponse.json(), projectPath: '/projects/' + project.id, flagPath: '/flags/' + flagResponse.json().id }
}

beforeAll(async () => {
  const sqlite = new DatabaseSync(filename)
  try {
    const migrations = new URL('../prisma/migrations/', import.meta.url)
    for (const name of readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort()) {
      sqlite.exec(readFileSync(new URL(name + '/migration.sql', migrations), 'utf8'))
    }
  } finally { sqlite.close() }
  for (const role of roles) await db.user.create({ data: { username: role, name: role, roleId: role, passwordHash: hashPassword('test-password') } })
  app = await createApp({ db })
  for (const role of roles) cookies[role] = await login(role)
})
afterAll(async () => {
  await app?.close()
  await db.$disconnect()
  rmSync(folder, { recursive: true })
})

it.each(roles)('protege endpoints reais conforme a matriz de %s', async (role) => {
  const { projectPath, flagPath } = await fixture('matrix-' + role.toLowerCase().replaceAll('_', '-'))
  const cookie = cookies[role]
  const all = [...roles]
  const audit: Role[] = ['ADMIN', 'TECH_LEAD']
  const toggle: Role[] = [...operatorRoles, 'QA']
  const onlyAdmin: Role[] = ['ADMIN']
  const paths: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; body?: object; allowed: Role[] }[] = [
    { method: 'GET', path: '/projects', allowed: all },
    { method: 'GET', path: projectPath, allowed: all },
    { method: 'GET', path: projectPath + '/flags', allowed: all },
    { method: 'GET', path: flagPath, allowed: all },
    { method: 'GET', path: flagPath + '/environments', allowed: all },
    { method: 'GET', path: projectPath + '/client-keys', allowed: all },
    { method: 'POST', path: '/projects', body: { name: 'Novo projeto', slug: 'new-' + role.toLowerCase().replaceAll('_', '-'), ...change }, allowed: operatorRoles },
    { method: 'PATCH', path: projectPath, body: { name: 'Projeto editado', ...change }, allowed: operatorRoles },
    { method: 'POST', path: projectPath + '/environments', body: { code: 'EXTRA', name: 'Ambiente extra', kind: 'production', ...change }, allowed: operatorRoles },
    { method: 'PATCH', path: projectPath + '/environments/ST1', body: { name: 'Ambiente editado', ...change }, allowed: operatorRoles },
    { method: 'DELETE', path: projectPath + '/environments/ST2', body: change, allowed: operatorRoles },
    { method: 'POST', path: projectPath + '/flags', body: { key: 'another-flag', name: 'Outra flag', type: 'boolean', category: 'release', defaultValue: false, ...change }, allowed: operatorRoles },
    { method: 'PATCH', path: flagPath, body: { name: 'Flag editada', ...change }, allowed: operatorRoles },
    { method: 'PATCH', path: flagPath + '/environments/UAT3', body: { rollout: 50, ...change }, allowed: operatorRoles },
    { method: 'PATCH', path: flagPath + '/environments/PROD/status', body: { enabled: true, ...change }, allowed: toggle },
    { method: 'POST', path: flagPath + '/kill-switch', body: { environment: 'UAT3', active: true, ...change }, allowed: operatorRoles },
    { method: 'POST', path: flagPath + '/rollback/preview', body: { environment: 'UAT3', revision: 2 }, allowed: operatorRoles },
    { method: 'POST', path: flagPath + '/rollback', body: { environment: 'UAT3', revision: 2, expectedRevision: 99999, ...change }, allowed: operatorRoles },
    { method: 'POST', path: projectPath + '/compare/copy', body: { source: 'ST1', target: 'UAT3', ...change }, allowed: operatorRoles },
    { method: 'GET', path: flagPath + '/history', allowed: audit },
    { method: 'GET', path: '/audit', allowed: audit },
    { method: 'GET', path: '/summary', allowed: audit },
    { method: 'GET', path: '/users', allowed: onlyAdmin },
    { method: 'POST', path: '/users', body: { username: 'created-' + role, name: 'Nova conta', password: 'new-password', role: 'VIEWER', reason: change.reason }, allowed: onlyAdmin },
    { method: 'PATCH', path: '/users/missing/role', body: { role: 'ADMIN', reason: change.reason }, allowed: onlyAdmin },
    { method: 'GET', path: projectPath + '/integrations', allowed: all },
    { method: 'POST', path: projectPath + '/integrations', body: { provider: 'github', event: 'pr-opened', code: '', ...change }, allowed: onlyAdmin },
    { method: 'DELETE', path: flagPath, body: change, allowed: operatorRoles },
    { method: 'DELETE', path: projectPath, body: change, allowed: operatorRoles },
  ]
  for (const { method, path, body, allowed } of paths) {
    const response = await request(method, path, body, cookie)
    const expected = !allowed.includes(role) ? 403 : path === '/users/missing/role' ? 404 : path.endsWith('/rollback') ? 409 : method === 'POST' && ['/projects', '/users', projectPath + '/flags'].includes(path) ? 201 : 200
    expect(response.statusCode, role + ' ' + method + ' ' + path + ': ' + response.body).toBe(expected)
  }
})

it('exige sessão nas requisições diretas e ignora cabeçalhos de perfil forjados', async () => {
  const paths = ['/projects', '/users', '/audit', '/summary', '/flags/missing', '/projects/missing/client-keys']
  for (const path of paths) expect((await request('GET', path, undefined, '')).statusCode).toBe(401)
  for (const path of ['/projects', '/users', '/projects/missing/environments', '/projects/missing/flags', '/flags/missing/rollback', '/flags/missing/kill-switch']) {
    expect((await request('POST', path, change, '')).statusCode).toBe(401)
  }
  const forged = await app.inject({ method: 'GET', url: '/api/v1/users', headers: { cookie: cookies.VIEWER, 'x-role': 'ADMIN', 'x-permissions': 'users:manage' } })
  expect(forged.statusCode).toBe(403)
})

it('limita QA ao estado, rejeita campos extras e preserva configuração, metadados e escopos', async () => {
  const { project, flag, flagPath } = await fixture('qa-contract')
  const path = flagPath + '/environments/UAT3/status'
  for (const fields of [{ rollout: 90 }, { name: 'Invadida' }, { rules: [] }, { killSwitch: true }, { role: 'ADMIN' }, { permissions: ['flags:update'] }, { value: true }, { offValue: true }]) {
    const response = await request('PATCH', path, { enabled: true, ...change, ...fields }, cookies.QA)
    expect(response.statusCode, response.body).toBe(400)
  }
  expect((await request('PATCH', flagPath + '/environments/UAT3', { enabled: true, ...change }, cookies.QA)).statusCode).toBe(403)
  expect((await request('POST', flagPath + '/rollback/preview', { environment: 'UAT3', revision: 2 }, cookies.QA)).statusCode).toBe(403)
  expect((await request('PATCH', flagPath, { role: 'ADMIN', ...change }, cookies.DEVELOPER)).statusCode).toBe(400)
  for (const code of ['ST1', 'UAT3', 'PROD']) expect((await request('PATCH', flagPath + '/environments/' + code + '/status', { enabled: true, ...change }, cookies.QA)).statusCode).toBe(200)
  const after = (await request('GET', flagPath)).json()
  expect(after.name).toBe(flag.name)
  expect(after.configurations.UAT3).toEqual({ enabled: true, value: true, offValue: false, rollout: 100, match: 'and', killSwitch: false, rules: [] })
  const scopeCookie = await request('POST', '/users', { username: 'scoped', name: 'QA com escopo', password: 'test-password', role: 'QA', reason: change.reason })
  await db.user.update({ where: { id: scopeCookie.json().id }, data: { environmentCodes: ['UAT3'] } })
  const scoped = await login('scoped')
  expect((await request('PATCH', flagPath + '/environments/PROD/status', { enabled: false, ...change }, scoped)).statusCode).toBe(403)
  expect((await request('PATCH', path, { enabled: false, ...change }, scoped)).statusCode).toBe(200)
  expect((await request('PATCH', flagPath + '/environments/OTHER/status', { enabled: false, ...change }, cookies.QA)).statusCode).toBe(404)
  expect((await request('PATCH', '/flags/missing/environments/UAT3/status', { enabled: true, ...change }, cookies.QA)).statusCode).toBe(404)
  const audit = (await request('GET', '/audit?project=' + project.id + '&actor=QA&operation=flag.enabled')).json()
  expect(audit.items).toHaveLength(3)
  expect(audit.items[0]).toMatchObject({ actorRole: 'QA', resourceType: 'flag', resourceId: flag.id, before: { enabled: false }, after: { enabled: true }, userId: expect.any(String), createdAt: expect.any(String) })
  expect((await request('PATCH', '/audit/' + audit.items[0].id, { after: {} })).statusCode).toBe(404)
  expect((await request('DELETE', '/audit/' + audit.items[0].id)).statusCode).toBe(404)
})

it('invalida sessões quando o perfil muda e mantém o perfil histórico da auditoria', async () => {
  const { flagPath } = await fixture('session-revoke')
  const created = await request('POST', '/users', { username: 'changing', name: 'Conta alterada', role: 'DEVELOPER', password: 'test-password', reason: change.reason })
  const cookie = await login('changing')
  expect((await request('PATCH', flagPath, { name: 'Autorizado', ...change }, cookie)).statusCode).toBe(200)
  expect((await request('PATCH', '/users/' + created.json().id + '/role', { role: 'VIEWER', reason: change.reason })).statusCode).toBe(200)
  expect((await request('PATCH', flagPath, { name: 'Negado', ...change }, cookie)).statusCode).toBe(401)
  expect((await request('GET', '/auth/me', undefined, cookie)).statusCode).toBe(401)
  const renewed = await login('changing')
  expect((await request('PATCH', flagPath, { name: 'Negado', ...change }, renewed)).statusCode).toBe(403)
  const audit = (await request('GET', '/audit?actor=changing')).json()
  expect(audit.items[0]).toMatchObject({ actorRole: 'DEVELOPER', operation: 'flag.updated' })
  const serialized = JSON.stringify((await request('GET', '/audit?limit=100')).json())
  for (const secret of ['passwordHash', 'test-password', 'new-password', 'feature_control_session']) expect(serialized).not.toContain(secret)
})

it('edita e arquiva ambientes no projeto sem apagar histórico ou afetar outras integrações', async () => {
  const first = await fixture('environment-first')
  const second = await fixture('environment-second')
  const input = { name: 'Nome local', kind: 'quality', ...change }
  expect((await request('PATCH', first.projectPath + '/environments/ST1', input, cookies.DEVELOPER)).statusCode).toBe(200)
  expect((await request('GET', first.projectPath)).json().environments.find(({ code }: { code: string }) => code === 'ST1').name).toBe(input.name)
  expect((await request('GET', second.projectPath)).json().environments.find(({ code }: { code: string }) => code === 'ST1').name).not.toBe(input.name)
  await request('PATCH', first.flagPath + '/environments/ST1/status', { enabled: true, ...change }, cookies.QA)
  const key = await db.clientKey.findUniqueOrThrow({ where: { projectId_environmentCode: { projectId: first.project.id, environmentCode: 'ST1' } } })
  expect((await request('DELETE', first.projectPath + '/environments/ST1', change, cookies.DEVELOPER)).statusCode).toBe(200)
  expect((await request('PATCH', first.flagPath + '/environments/ST1/status', { enabled: false, ...change }, cookies.QA)).statusCode).toBe(404)
  expect(await db.auditLog.count({ where: { projectId: first.project.id, environmentCode: 'ST1' } })).toBe(3)
  const evaluation = await app.inject({ method: 'POST', url: '/api/v1/evaluate', headers: { 'x-client-key': key.publicKey }, payload: { project: first.project.slug, environment: 'ST1' } })
  expect(evaluation.statusCode).toBe(403)
  const otherKey = await db.clientKey.findUniqueOrThrow({ where: { projectId_environmentCode: { projectId: second.project.id, environmentCode: 'ST1' } } })
  const unaffected = await app.inject({ method: 'POST', url: '/api/v1/evaluate', headers: { 'x-client-key': otherKey.publicKey }, payload: { project: second.project.slug, environment: 'ST1' } })
  expect(unaffected.statusCode, unaffected.body).toBe(200)
})

it('remove credenciais de snapshots de auditoria sem modificar os dados operacionais', async () => {
  const { projectPath } = await fixture('audit-redaction')
  const defaultValue = { accessToken: 'private-token', api_key: 'private-key', nested: [{ password: 'private-password', safe: true }] }
  const response = await request('POST', projectPath + '/flags', {
    key: 'json-config', name: 'Configuração JSON', type: 'json', category: 'operational', defaultValue, ...change,
  })
  expect(response.statusCode, response.body).toBe(201)
  const flag = response.json()
  await request('PATCH', '/flags/' + flag.id, { name: 'Configuração editada', ...change })
  expect((await request('GET', '/flags/' + flag.id)).json().defaultValue).toEqual(defaultValue)
  const audit = (await request('GET', '/audit?flagId=' + flag.id)).json()
  const serialized = JSON.stringify(audit)
  for (const secret of ['private-token', 'private-key', 'private-password']) expect(serialized).not.toContain(secret)
  expect(audit.items[0].before.defaultValue).toEqual({ accessToken: '[REDACTED]', api_key: '[REDACTED]', nested: [{ password: '[REDACTED]', safe: true }] })
})
