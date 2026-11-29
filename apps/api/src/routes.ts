import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { settings } from './config'
import type { EvaluationContext } from '@feature-control/shared-types'
import { newConfiguration, permissions, roles } from '@feature-control/shared-types'
import { createLocalIdentity, requireRole, sessionAge } from './providers/auth'
import { flagInclude, listProjects, requireFlag, requireProject, requireProjectEnvironment, toFlag, toProject } from './repositories/flags'
import * as schema from './schemas/contracts'
import { createAdminService } from './services/admin'
import { evaluate } from './services/evaluate'
import { ApiError } from './domain/errors'
import { integrationInput } from './adapters/integrations'
import { health } from './services/health'

const params = z.object({ id: schema.id })
const scope = params.extend({ environment: schema.environmentCode })
const revisionNumber = z.number().int().positive()
const cookie = 'feature_control_session'
const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: settings.secureCookie, maxAge: sessionAge }

export function registerRoutes(app: FastifyInstance, db: PrismaClient) {
  const identity = createLocalIdentity(db)
  const admin = createAdminService(db)

  function actor(request: FastifyRequest) {
    return identity.authenticate(request.cookies[cookie])
  }

  function user({ username, name, role, environmentCodes }: Awaited<ReturnType<typeof actor>>) {
    return { username, name, role, environmentCodes }
  }

  function adminRoute(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, summary: string,
    handler: (request: FastifyRequest, current: Awaited<ReturnType<typeof actor>>, reply: FastifyReply) => unknown) {
    app.route({ method, url: '/api/v1' + url, schema: { summary, tags: ['Administração'], security: [{ session: [] }] },
      handler: async (request, reply) => handler(request, await actor(request), reply) })
  }

  app.get('/health', { schema: { summary: 'Estado do processo' } }, async () => ({ status: 'ok' }))
  app.get('/ready', { schema: { summary: 'Disponibilidade do banco' } }, async () => {
    try {
      await db.project.count()
      return { status: 'ready' }
    } catch {
      throw new ApiError(503, 'Banco indisponível')
    }
  })

  app.post('/api/v1/auth/login', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: { summary: 'Iniciar sessão local', body: z.toJSONSchema(schema.loginInput, { target: 'draft-7' }), tags: ['Sessão'] },
  }, async (request, reply) => {
    const { username, password } = schema.loginInput.parse(request.body)
    const session = await identity.login(username, password)
    reply.setCookie(cookie, session.token, cookieOptions)
    return user(session.user)
  })
  app.post('/api/v1/auth/logout', { schema: { summary: 'Encerrar sessão', tags: ['Sessão'] } }, async (_request, reply) => {
    return reply.clearCookie(cookie, { path: '/' }).code(204).send()
  })
  adminRoute('GET', '/auth/me', 'Consultar sessão', (_request, current) => user(current))
  app.patch('/api/v1/auth/password', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: { summary: 'Alterar a própria senha', tags: ['Sessão'], security: [{ session: [] }] },
  }, async (request, reply) => {
    const current = await actor(request)
    const { currentPassword, newPassword } = schema.changePassword.parse(request.body)
    const token = await identity.changePassword(current.id, currentPassword, newPassword)
    return reply.setCookie(cookie, token, cookieOptions).code(204).send()
  })

  adminRoute('GET', '/users', 'Listar contas e perfis de acesso', (request, current) => {
    const { page, limit } = schema.page.parse(request.query)
    return admin.users(current, page, limit)
  })
  adminRoute('POST', '/users', 'Cadastrar usuário', async (request, current, reply) => {
    const account = await admin.createUser(current, schema.createUser.parse(request.body))
    return reply.code(201).send(account)
  })
  const userRole = z.strictObject({ role: z.enum(roles), reason: schema.reason })
  adminRoute('PATCH', '/users/:id/role', 'Alterar perfil de acesso', (request, current) => {
    const { role, reason } = userRole.parse(request.body)
    return admin.changeUserRole(current, params.parse(request.params).id, role, reason)
  })

  app.post('/api/v1/evaluate', {
    schema: { summary: 'Avaliar flags em um ambiente', tags: ['Avaliação'], security: [{ clientKey: [] }],
      body: z.toJSONSchema(schema.evaluateInput, { io: 'input', target: 'draft-7' }) },
  }, async (request, reply) => {
    const { project, environment, context, keys } = schema.evaluateInput.parse(request.body)
    const key = request.headers['x-client-key']
    reply.header('Cache-Control', 'no-store')
    return evaluate(db, typeof key === 'string' ? key : undefined, project, environment, context as EvaluationContext, keys)
  })

  adminRoute('GET', '/projects', 'Listar projetos', async (request) => {
    const { page, limit } = schema.page.parse(request.query)
    const [total, rows] = await listProjects(db, page, limit)
    return { items: rows.map(toProject), total, page, limit }
  })
  adminRoute('POST', '/projects', 'Criar projeto', async (request, current, reply) => {
    const { reason, confirmProduction, ...data } = schema.projectInput.extend(schema.mutation.shape).parse(request.body)
    reply.code(201)
    return admin.createProject(current, data, { reason, confirmProduction })
  })
  adminRoute('GET', '/projects/:id', 'Consultar projeto', (request) => requireProject(db, params.parse(request.params).id))
  adminRoute('PATCH', '/projects/:id', 'Editar projeto', (request, current) => {
    const { reason, confirmProduction, ...data } = schema.projectInput.extend({
      description: schema.projectInput.shape.description.removeDefault(),
    }).partial().extend(schema.mutation.shape).parse(request.body)
    return admin.updateProject(current, params.parse(request.params).id, data, { reason, confirmProduction })
  })
  adminRoute('DELETE', '/projects/:id', 'Arquivar projeto', (request, current) =>
    admin.updateProject(current, params.parse(request.params).id, {}, schema.mutation.parse(request.body), true))
  adminRoute('POST', '/projects/:id/environments', 'Adicionar ambiente', (request, current) => {
    const { reason, confirmProduction, ...data } = schema.environmentInput.extend(schema.mutation.shape).parse(request.body)
    return admin.addEnvironment(current, params.parse(request.params).id, data, { reason, confirmProduction })
  })
  adminRoute('GET', '/projects/:id/client-keys', 'Consultar identificadores públicos', async (request) => {
    const project = await requireProject(db, params.parse(request.params).id)
    return db.clientKey.findMany({ where: { projectId: project.id }, select: { environmentCode: true, publicKey: true } })
  })
  adminRoute('GET', '/projects/:id/flags', 'Listar flags', (request) =>
    admin.flags(params.parse(request.params).id, schema.flagQuery.parse(request.query)))
  adminRoute('POST', '/projects/:id/flags', 'Criar flag', (request, current, reply) => {
    const { reason, confirmProduction, ...data } = schema.createFlag.parse(request.body)
    reply.code(201)
    return admin.createFlag(current, params.parse(request.params).id, data, { reason, confirmProduction })
  })
  adminRoute('GET', '/flags/:id', 'Consultar flag', (request) => requireFlag(db, params.parse(request.params).id))
  adminRoute('PATCH', '/flags/:id', 'Editar flag', (request, current) => {
    const { reason, confirmProduction, ...data } = schema.flagInput.omit({ type: true, key: true })
      .extend({
        description: schema.flagInput.shape.description.removeDefault(),
        owner: schema.flagInput.shape.owner.removeDefault(),
        tags: schema.flagInput.shape.tags.removeDefault(),
        expiresAt: schema.flagInput.shape.expiresAt.removeDefault(),
      })
      .partial().extend(schema.mutation.shape).parse(request.body)
    return admin.updateFlag(current, params.parse(request.params).id, data, { reason, confirmProduction })
  })
  adminRoute('DELETE', '/flags/:id', 'Arquivar flag', (request, current) =>
    admin.updateFlag(current, params.parse(request.params).id, {}, schema.mutation.parse(request.body), true))
  adminRoute('GET', '/flags/:id/environments', 'Consultar ambientes da flag', async (request) => {
    const flag = await requireFlag(db, params.parse(request.params).id)
    const project = await requireProject(db, flag.projectId)
    return { environments: project.environments, configurations: flag.configurations }
  })
  adminRoute('PATCH', '/flags/:id/environments/:environment', 'Editar configuração de ambiente', (request, current) => {
    const { id, environment } = scope.parse(request.params)
    const { reason, confirmProduction, ...patch } = schema.configuration.omit({ killSwitch: true }).partial()
      .extend(schema.mutation.shape).strict().parse(request.body)
    return admin.updateConfiguration(current, id, environment, patch, { reason, confirmProduction })
  })
  adminRoute('POST', '/flags/:id/kill-switch', 'Ativar ou desativar Kill Switch', (request, current) => {
    const { environment, active, ...change } = schema.mutation.extend({
      environment: schema.environmentCode, active: z.boolean(),
    }).parse(request.body)
    return admin.killSwitch(current, params.parse(request.params).id, environment, active, change)
  })
  const rollback = z.object({ environment: schema.environmentCode, revision: revisionNumber })
  adminRoute('POST', '/flags/:id/rollback/preview', 'Prévia da restauração', (request, current) => {
    const input = rollback.parse(request.body)
    return admin.preview(current, params.parse(request.params).id, input.environment, input.revision)
  })
  adminRoute('POST', '/flags/:id/rollback', 'Restaurar configuração', (request, current) => {
    const { environment, revision, expectedRevision, ...change } = rollback.extend({
      ...schema.mutation.shape, expectedRevision: revisionNumber,
    }).parse(request.body)
    return admin.rollback(current, params.parse(request.params).id, environment, revision, expectedRevision, change)
  })
  adminRoute('POST', '/projects/:id/compare/copy', 'Copiar configuração entre ambientes', (request, current) => {
    const { source, target, flagIds, ...change } = schema.mutation.extend({
      source: schema.environmentCode, target: schema.environmentCode, flagIds: z.array(schema.id).min(1).max(100).optional(),
    }).parse(request.body)
    return admin.copy(current, params.parse(request.params).id, source, target, flagIds, change)
  })
  adminRoute('GET', '/flags/:id/history', 'Consultar revisões da flag', async (request, current) => {
    requireRole(current, permissions.configureFlag)
    const flag = await requireFlag(db, params.parse(request.params).id)
    const { environment, page, limit } = schema.page.extend({ environment: schema.environmentCode.optional() }).parse(request.query)
    if (environment) requireProjectEnvironment(await requireProject(db, flag.projectId), environment)
    const where = { flagId: flag.id, environmentCode: environment }
    const [total, rows] = await db.$transaction([db.flagRevision.count({ where }), db.flagRevision.findMany({
      where, orderBy: [{ revision: 'desc' }, { environmentCode: 'asc' }], skip: (page - 1) * limit, take: limit,
    })])
    return { items: rows.map((row) => ({ ...row, snapshot: schema.configuration.parse(row.snapshot) })), total, page, limit }
  })
  adminRoute('GET', '/audit', 'Consultar auditoria', async (request, current) => {
    requireRole(current, permissions.viewReportsAndAudit)
    const { project, flagId, environment, page, limit } = schema.page.extend({
      project: schema.id.optional(), flagId: schema.id.optional(), environment: schema.environmentCode.optional(),
    }).parse(request.query)
    return admin.audit({ projectId: project ? (await requireProject(db, project)).id : undefined, flagId, environmentCode: environment }, page, limit)
  })
  adminRoute('GET', '/summary', 'Consultar indicadores da plataforma', async (_request, current) => {
    requireRole(current, permissions.viewReportsAndAudit)
    const [projects, rows] = await db.$transaction([
      db.project.findMany({ include: { environments: { include: { environment: true } }, _count: { select: { flags: true } } } }),
      db.featureFlag.findMany({ include: flagInclude }),
    ])
    const flags = rows.map(toFlag)
    const activeProjects = projects.filter(({ status }) => status === 'active')
    const distribution: Record<string, { enabled: number; total: number }> = Object.create(null)
    let enabled = 0, partial = 0, killSwitch = 0, inactive = 0, expired = 0
    const findings = []
    for (const row of activeProjects) {
      const project = toProject(row)
      const items = flags.filter((flag) => flag.projectId === project.id)
      findings.push(...health(project, items).map((finding) => ({ ...finding, project: project.name })))
      for (const flag of items.filter(({ status }) => status === 'active')) {
        if (flag.category === 'kill-switch') killSwitch++
        if (flag.expiresAt && Date.parse(flag.expiresAt) < Date.now()) expired++
        let on = false, hasPartial = false
        for (const { code } of project.environments) {
          const item = distribution[code] ??= { enabled: 0, total: 0 }
          const config = flag.configurations[code] ?? newConfiguration(flag.defaultValue)
          item.total++
          if (config.enabled && !config.killSwitch && config.rollout > 0) {
            item.enabled++
            on = true
            if (config.rollout < 100) hasPartial = true
          }
        }
        if (on) enabled++
        else inactive++
        if (hasPartial) partial++
      }
    }
    return { projects: projects.length, flags: flags.length, enabled, inactive, expired, partial, killSwitch, distribution,
      findings, recent: (await admin.audit({}, 1, 8)).items }
  })
  adminRoute('GET', '/projects/:id/integrations', 'Consultar eventos e versões de deployment', async (request) => {
    const project = await requireProject(db, params.parse(request.params).id)
    const { page, limit } = schema.page.parse(request.query)
    const where = { projectId: project.id }
    const [total, events, versions, flags] = await db.$transaction([
      db.integrationEvent.count({ where }),
      db.integrationEvent.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      db.integrationEvent.findMany({ where: { ...where, provider: 'azure-devops', event: 'deployed' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], distinct: ['environmentCode'] }),
      db.featureFlag.findMany({ where, select: { key: true } }),
    ])
    const known = new Set(flags.map(({ key }) => key))
    return {
      simulated: true, page, limit, total,
      deployed: Object.fromEntries(versions.map((item) => [item.environmentCode, item.version])),
      items: events.map((item) => ({ ...item, unknown: z.array(schema.key).parse(item.references).filter((key) => !known.has(key)) })),
    }
  })
  adminRoute('POST', '/projects/:id/integrations', 'Registrar evento simulado', (request, current) => {
    return admin.integration(current, params.parse(request.params).id, integrationInput.parse(request.body), schema.mutation.parse(request.body))
  })
}
