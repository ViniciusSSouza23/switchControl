import type { Prisma, PrismaClient } from '@prisma/client'
import type { z } from 'zod'
import { defaultEnvironments, matchesType, newConfiguration, permissionsForRole, roles } from '@feature-control/shared-types'
import type { Configuration, Environment, FeatureFlag, Permission, Project, Role } from '@feature-control/shared-types'
import { ApiError } from '../domain/errors'
import { auditSnapshot } from '../domain/audit'
import { settings } from '../config'
import { confirmProduction, hashPassword, requireEnvironment, requirePermission, toAccount } from '../providers/auth'
import type { Actor } from '../providers/auth'
import {
  asJson, dbJson, flagInclude, linkEnvironment, requireFlag, requireProject,
  requireProjectEnvironment, saveConfiguration, toFlag,
} from '../repositories/flags'
import type { Transaction } from '../repositories/flags'
import { configuration } from '../schemas/contracts'
import type { createUser, environmentInput, flagInput, flagQuery, mutation, projectInput } from '../schemas/contracts'
import { azureMock, githubMock } from '../adapters/integrations'
import type { IntegrationInput } from '../adapters/integrations'

type Change = z.output<typeof mutation>
type Audit = { flagId?: string; code?: string; resourceType?: string; resourceId?: string; operation: string; before: unknown; after: unknown }
const accountFields = { id: true, username: true, name: true, roleId: true, environmentCodes: true } as const

export function createAdminService(db: PrismaClient) {
  let previous: Promise<unknown> = Promise.resolve()
  function write<T>(actor: Actor, permission: Permission, run: (tx: Transaction) => Promise<T>): Promise<T> {
    requirePermission(actor, permission)
    const result = previous.then(() => db.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: actor.id }, select: accountFields })
      if (!current) throw new ApiError(401, 'Sessão inválida')
      const account = toAccount(current)
      requirePermission(account, permission)
      Object.assign(actor, account)
      return run(tx)
    }, { timeout: settings.transactionTimeoutMs }))
    previous = result.catch(() => undefined)
    return result
  }

  async function record(
    tx: Transaction, actor: Actor, projectId: string, change: Change, entry: Audit, revision?: number,
  ): Promise<number> {
    const next = revision ?? (await tx.project.update({
      where: { id: projectId }, data: { revision: { increment: 1 } }, select: { revision: true },
    })).revision
    await tx.auditLog.create({ data: {
      projectId, userId: actor.id, actor: actor.username, actorRole: actor.role, flagId: entry.flagId,
      resourceType: entry.resourceType ?? (entry.flagId ? 'flag' : entry.code ? 'environment' : 'project'),
      resourceId: entry.resourceId ?? entry.flagId ?? entry.code ?? projectId,
      environmentCode: entry.code, operation: entry.operation, before: dbJson(auditSnapshot(entry.before)),
      after: dbJson(auditSnapshot(entry.after)), reason: change.reason, revision: next,
    } })
    return next
  }

  function approveProjectScope(actor: Actor, project: Project, change: Change): void {
    for (const environment of project.environments) {
      requireEnvironment(actor, environment)
      confirmProduction(environment, change.confirmProduction)
    }
  }

  async function persist(
    tx: Transaction, actor: Actor, flag: FeatureFlag, environment: Environment,
    next: Configuration, change: Change, operation: string, revision?: number,
  ): Promise<number> {
    if (!matchesType(flag.type, next.value) || !matchesType(flag.type, next.offValue)) {
      throw new ApiError(400, 'Os valores ativo e de desligamento devem corresponder ao tipo da flag')
    }
    const before = flag.configurations[environment.code] ?? newConfiguration(flag.defaultValue)
    await saveConfiguration(tx, flag, environment.code, next)
    await tx.featureFlag.update({ where: { id: flag.id }, data: { updatedAt: new Date() } })
    const nextRevision = await record(tx, actor, flag.projectId, change, {
      flagId: flag.id, code: environment.code, operation, before, after: next,
    }, revision)
    await tx.flagRevision.create({ data: {
      flagId: flag.id, projectId: flag.projectId, environmentCode: environment.code,
      revision: nextRevision, snapshot: dbJson(next),
    } })
    return nextRevision
  }

  async function modifyConfiguration(
    actor: Actor, flagId: string, code: string, change: Change,
    operation: string, make: (tx: Transaction, flag: FeatureFlag, before: Configuration) => Configuration | Promise<Configuration>,
    permission: 'flags:update' | 'flags:toggle' = 'flags:update',
  ) {
    return write(actor, permission, async (tx) => {
      const flag = await requireFlag(tx, flagId, true)
      const project = await requireProject(tx, flag.projectId, true)
      const environment = requireProjectEnvironment(project, code)
      requireEnvironment(actor, environment)
      confirmProduction(environment, change.confirmProduction)
      const before = flag.configurations[code] ?? newConfiguration(flag.defaultValue)
      const after = await make(tx, flag, before)
      const revision = await persist(tx, actor, flag, environment, after, change, operation)
      return { configuration: after, revision }
    })
  }

  async function rollbackPreview(tx: Transaction, actor: Actor, flag: FeatureFlag, code: string, revision: number) {
    const project = await requireProject(tx, flag.projectId)
    requireEnvironment(actor, requireProjectEnvironment(project, code))
    const target = await tx.flagRevision.findUnique({
      where: { flagId_environmentCode_revision: { flagId: flag.id, environmentCode: code, revision } },
    })
    if (!target) throw new ApiError(404, 'Revisão não encontrada neste ambiente')
    return {
      before: flag.configurations[code] ?? newConfiguration(flag.defaultValue),
      after: configuration.parse(target.snapshot),
      revision: project.revision,
    }
  }

  return {
    async users(actor: Actor, page: number, limit: number) {
      requirePermission(actor, 'users:manage')
      const [total, rows] = await db.$transaction([
        db.user.count(),
        db.user.findMany({ select: accountFields, orderBy: { username: 'asc' }, skip: (page - 1) * limit, take: limit }),
      ])
      return { items: rows.map(toAccount), total, page, limit }
    },
    createUser(actor: Actor, { username, name, password, role, reason }: z.output<typeof createUser>) {
      requirePermission(actor, 'roles:manage')
      return write(actor, 'users:manage', async (tx) => {
        requirePermission(actor, 'roles:manage')
        const existing = await tx.user.findUnique({ where: { username }, select: { id: true } })
        if (existing) throw new ApiError(409, 'Já existe uma conta com esse login')

        const saved = await tx.user.create({
          data: { username, name, passwordHash: hashPassword(password), roleId: role },
          select: accountFields,
        })
        await tx.auditLog.create({ data: {
          userId: actor.id, actor: actor.username, actorRole: actor.role, resourceType: 'user', resourceId: saved.id, operation: 'user.created', reason,
          before: dbJson(null), after: { username, name, role },
        } })
        return toAccount(saved)
      })
    },
    changeUserRole(actor: Actor, id: string, role: Role, reason: string) {
      return write(actor, 'roles:manage', async (tx) => {
        const target = await tx.user.findUnique({ where: { id }, select: accountFields })
        if (!target) throw new ApiError(404, 'Usuário não encontrado')
        if (target.roleId === role) return toAccount(target)
        const administrativeRoles = roles.filter((id) => permissionsForRole(id).includes('roles:manage'))
        if (permissionsForRole(target.roleId).includes('roles:manage') && !permissionsForRole(role).includes('roles:manage') &&
          await tx.user.count({ where: { roleId: { in: administrativeRoles } } }) === 1) {
          throw new ApiError(409, 'A plataforma precisa manter pelo menos um administrador')
        }

        const saved = await tx.user.update({ where: { id }, data: { roleId: role, sessionVersion: { increment: 1 } }, select: accountFields })
        await tx.auditLog.create({ data: {
          userId: actor.id, actor: actor.username, actorRole: actor.role, resourceType: 'user', resourceId: id, operation: 'user.role-changed', reason,
          before: { username: target.username, role: target.roleId },
          after: { username: target.username, role },
        } })
        return toAccount(saved)
      })
    },
    createProject(actor: Actor, data: z.output<typeof projectInput>, change: Change) {
      return write(actor, 'projects:create', async (tx) => {
        for (const environment of defaultEnvironments) requireEnvironment(actor, environment)
        const row = await tx.project.create({ data })
        for (const environment of defaultEnvironments) {
          await tx.environment.upsert({ where: { code: environment.code }, create: environment, update: {} })
          await linkEnvironment(tx, row.id, environment.code)
        }
        await record(tx, actor, row.id, change, { operation: 'project.created', before: null, after: data })
        return requireProject(tx, row.id)
      })
    },
    updateProject(actor: Actor, id: string, data: Partial<z.output<typeof projectInput>>, change: Change, archive = false) {
      return write(actor, archive ? 'projects:delete' : 'projects:update', async (tx) => {
        const before = await requireProject(tx, id, true)
        if (archive || (data.slug && data.slug !== before.slug)) approveProjectScope(actor, before, change)
        await tx.project.update({ where: { id: before.id }, data: { ...data, ...(archive ? { status: 'archived' } : {}) } })
        await record(tx, actor, before.id, change, { operation: archive ? 'project.archived' : 'project.updated', before, after: await requireProject(tx, before.id) })
        return requireProject(tx, before.id)
      })
    },
    addEnvironment(actor: Actor, id: string, data: z.output<typeof environmentInput>, change: Change) {
      return write(actor, 'environments:create', async (tx) => {
        requireEnvironment(actor, data)
        confirmProduction(data, change.confirmProduction)
        const project = await requireProject(tx, id, true)
        const existing = await tx.environment.findUnique({ where: { code: data.code } })
        if (existing && (existing.kind !== data.kind || existing.name !== data.name)) {
          throw new ApiError(409, 'Código de ambiente já cadastrado com outro nome ou classe')
        }
        if (!existing) await tx.environment.create({ data })
        await linkEnvironment(tx, project.id, data.code)
        const revision = await record(tx, actor, project.id, change, { code: data.code, operation: 'environment.added', before: null, after: data })
        const flags = await tx.featureFlag.findMany({ where: { projectId: project.id, status: 'active' }, select: { id: true, defaultValue: true } })
        for (const flag of flags) {
          await tx.flagRevision.create({ data: { flagId: flag.id, projectId: project.id, environmentCode: data.code, revision,
            snapshot: dbJson(newConfiguration(asJson(flag.defaultValue))) } })
        }
        return requireProject(tx, project.id)
      })
    },
    updateEnvironment(actor: Actor, identifier: string, code: string, data: Partial<Pick<Environment, 'name' | 'kind'>>, change: Change, archive = false) {
      return write(actor, archive ? 'environments:delete' : 'environments:update', async (tx) => {
        const project = await requireProject(tx, identifier, true)
        const before = requireProjectEnvironment(project, code)
        requireEnvironment(actor, before)
        confirmProduction(before, change.confirmProduction)
        const after = { ...before, ...data }
        confirmProduction(after, change.confirmProduction)
        await tx.projectEnvironment.update({
          where: { projectId_environmentCode: { projectId: project.id, environmentCode: code } },
          data: { ...data, ...(archive ? { archived: true } : {}) },
        })
        await record(tx, actor, project.id, change, {
          code, operation: archive ? 'environment.archived' : 'environment.updated', before, after: archive ? null : after,
        })
        return requireProject(tx, project.id)
      })
    },
    async flags(identifier: string, query: z.output<typeof flagQuery>) {
      const project = await requireProject(db, identifier)
      if (query.environment) requireProjectEnvironment(project, query.environment)
      const text = query.q ? { contains: query.q } : undefined
      const where: Prisma.FeatureFlagWhereInput = {
        projectId: project.id, category: query.category, owner: query.owner ? { contains: query.owner } : undefined,
        OR: text ? [{ key: text }, { name: text }, { description: text }] : undefined,
        status: query.status === 'archived' ? 'archived' : query.status ? 'active' : undefined,
      }
      const enabled = { enabled: true, killSwitch: false, environmentCode: query.environment }
      if (query.status === 'enabled') where.configurations = { some: enabled }
      if (query.status === 'disabled') where.configurations = { none: enabled }
      if (query.status === 'expired') where.expiresAt = { lt: new Date() }
      const [total, rows] = await db.$transaction([
        db.featureFlag.count({ where }),
        db.featureFlag.findMany({
          where, include: flagInclude, orderBy: [{ [query.sort]: query.direction }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit, take: query.limit,
        }),
      ])
      return { items: rows.map(toFlag), total, page: query.page, limit: query.limit }
    },
    createFlag(actor: Actor, identifier: string, data: z.output<typeof flagInput>, change: Change) {
      return write(actor, 'flags:create', async (tx) => {
        const project = await requireProject(tx, identifier, true)
        const row = await tx.featureFlag.create({ data: {
          ...data, defaultValue: dbJson(data.defaultValue), projectId: project.id,
        } })
        const after = await requireFlag(tx, row.id)
        const revision = await record(tx, actor, project.id, change, {
          flagId: row.id, operation: 'flag.created', before: null, after,
        })
        for (const { code } of project.environments) {
          await tx.flagRevision.create({ data: { flagId: row.id, projectId: project.id, environmentCode: code, revision, snapshot: dbJson(newConfiguration(data.defaultValue)) } })
        }
        return after
      })
    },
    updateFlag(actor: Actor, id: string, data: Partial<Omit<z.output<typeof flagInput>, 'key' | 'type'>>, change: Change, archive = false) {
      return write(actor, archive ? 'flags:delete' : 'flags:update', async (tx) => {
        const before = await requireFlag(tx, id, true)
        const project = await requireProject(tx, before.projectId, true)
        if (archive || data.defaultValue !== undefined) approveProjectScope(actor, project, change)
        if (data.defaultValue !== undefined && !matchesType(before.type, data.defaultValue)) {
          throw new ApiError(400, 'Valor padrão incompatível com o tipo da flag')
        }
        await tx.featureFlag.update({ where: { id }, data: {
          ...data, defaultValue: data.defaultValue === undefined ? undefined : dbJson(data.defaultValue),
          ...(archive ? { status: 'archived' } : {}),
        } })
        const after = await requireFlag(tx, id)
        await record(tx, actor, before.projectId, change, { flagId: id, operation: archive ? 'flag.archived' : 'flag.updated', before, after })
        return after
      })
    },
    updateConfiguration(actor: Actor, id: string, code: string, patch: Partial<Omit<Configuration, 'killSwitch'>>, change: Change) {
      return modifyConfiguration(actor, id, code, change, 'configuration.updated', (_tx, _flag, before) => ({ ...before, ...patch }))
    },
    toggle(actor: Actor, id: string, code: string, enabled: boolean, change: Change) {
      return modifyConfiguration(actor, id, code, change, enabled ? 'flag.enabled' : 'flag.disabled',
        (_tx, _flag, before) => ({ ...before, enabled }), 'flags:toggle')
    },
    killSwitch(actor: Actor, id: string, code: string, active: boolean, change: Change) {
      requirePermission(actor, 'flags:update')
      return modifyConfiguration(actor, id, code, change, active ? 'kill-switch.enabled' : 'kill-switch.disabled',
        (_tx, _flag, before) => ({ ...before, killSwitch: active }))
    },
    async preview(actor: Actor, id: string, code: string, revision: number) {
      requirePermission(actor, 'flags:update')
      return db.$transaction(async (tx) => rollbackPreview(tx, actor, await requireFlag(tx, id), code, revision))
    },
    rollback(actor: Actor, id: string, code: string, revision: number, expectedRevision: number, change: Change) {
      requirePermission(actor, 'flags:update')
      return modifyConfiguration(actor, id, code, change, 'configuration.rollback', async (tx, flag) => {
        const preview = await rollbackPreview(tx, actor, flag, code, revision)
        if (preview.revision !== expectedRevision) throw new ApiError(409, 'A configuração mudou. Gere uma nova prévia.')
        return preview.after
      })
    },
    copy(actor: Actor, identifier: string, source: string, target: string, flagIds: string[] | undefined, change: Change) {
      requirePermission(actor, 'flags:update')
      if (source === target) throw new ApiError(400, 'Selecione ambientes diferentes')
      return write(actor, 'flags:update', async (tx) => {
        const project = await requireProject(tx, identifier, true)
        const from = requireProjectEnvironment(project, source)
        const to = requireProjectEnvironment(project, target)
        requireEnvironment(actor, to)
        confirmProduction(from, change.confirmProduction)
        confirmProduction(to, change.confirmProduction)
        const rows = await tx.featureFlag.findMany({
          where: { projectId: project.id, status: 'active', id: flagIds ? { in: flagIds } : undefined }, include: flagInclude,
        })
        if (!rows.length || (flagIds && rows.length !== new Set(flagIds).size)) throw new ApiError(400, 'Selecione flags ativas do projeto')
        let revision: number | undefined
        for (const flag of rows.map(toFlag)) {
          revision = await persist(tx, actor, flag, to, flag.configurations[source] ?? newConfiguration(flag.defaultValue),
            change, 'configuration.copied', revision)
        }
        return { copied: rows.length, revision }
      })
    },
    integration(actor: Actor, identifier: string, input: IntegrationInput, change: Change) {
      requirePermission(actor, 'integrations:manage')
      const event = input.provider === 'github' ? githubMock.normalize(input) : azureMock.normalize(input)
      return write(actor, 'integrations:manage', async (tx) => {
        const project = await requireProject(tx, identifier, true)
        if (event.environmentCode) {
          const environment = requireProjectEnvironment(project, event.environmentCode)
          requireEnvironment(actor, environment)
          confirmProduction(environment, change.confirmProduction)
        }
        const row = await tx.integrationEvent.create({ data: { ...event, projectId: project.id } })
        await record(tx, actor, project.id, change, { code: event.environmentCode, resourceType: 'integration', resourceId: row.id, operation: 'integration.' + event.event, before: null, after: row })
        return row
      })
    },
    async audit(where: Prisma.AuditLogWhereInput, page: number, limit: number) {
      const [total, items] = await db.$transaction([
        db.auditLog.count({ where }),
        db.auditLog.findMany({
          where, include: { project: { select: { name: true, slug: true } }, flag: { select: { key: true } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit,
        }),
      ])
      return { items, total, page, limit }
    },
  }
}
