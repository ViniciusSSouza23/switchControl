import { Prisma } from '@prisma/client'
import type { Environment as DbEnvironment, PrismaClient } from '@prisma/client'
import type { Configuration, Environment, FeatureFlag, Json, Project } from '@feature-control/shared-types'
import { ApiError } from '../domain/errors'
import { json } from '../schemas/contracts'
import { digest } from '../providers/auth'
import { randomBytes } from 'node:crypto'

export type Transaction = Prisma.TransactionClient
export const flagInclude = {
  configurations: { include: { rules: { orderBy: { position: 'asc' } } } },
} satisfies Prisma.FeatureFlagInclude
const projectInclude = {
  environments: { where: { archived: false }, include: { environment: true } },
  _count: { select: { flags: { where: { status: 'active' } } } },
} satisfies Prisma.ProjectInclude
type FlagRow = Prisma.FeatureFlagGetPayload<{ include: typeof flagInclude }>
type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof projectInclude }>

export function dbJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  const parsed = json(value)
  return parsed === null ? Prisma.JsonNull : parsed
}

export function toEnvironment(row: DbEnvironment): Environment {
  return { code: row.code, name: row.name, kind: row.kind as Environment['kind'] }
}

export function toConfiguration(row: FlagRow['configurations'][number]): Configuration {
  return {
    enabled: row.enabled, value: json(row.value), offValue: json(row.offValue), killSwitch: row.killSwitch,
    rollout: row.rollout, match: row.match as Configuration['match'],
    rules: row.rules.map((rule) => ({ attribute: rule.attribute, operator: rule.operator as Configuration['rules'][number]['operator'], value: json(rule.value) })),
  }
}

export function toFlag(row: FlagRow): FeatureFlag {
  return {
    id: row.id, projectId: row.projectId, key: row.key, name: row.name, description: row.description,
    type: row.type as FeatureFlag['type'], category: row.category as FeatureFlag['category'],
    defaultValue: json(row.defaultValue), owner: row.owner, tags: row.tags as string[],
    status: row.status as FeatureFlag['status'], expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    configurations: Object.fromEntries(row.configurations.map((config) => [config.environmentCode, toConfiguration(config)])),
  }
}

export function toProject(row: ProjectRow): Project {
  return {
    id: row.id, name: row.name, slug: row.slug, description: row.description,
    status: row.status as Project['status'], revision: row.revision,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    environments: row.environments.map(({ environment, name, kind }) => toEnvironment({ ...environment, name: name ?? environment.name, kind: kind ?? environment.kind })).sort((a, b) =>
      (a.kind === 'production' ? 1 : 0) - (b.kind === 'production' ? 1 : 0) ||
      (a.kind === 'quality' ? 1 : 0) - (b.kind === 'quality' ? 1 : 0) || a.code.localeCompare(b.code, undefined, { numeric: true })),
    flagCount: row._count.flags,
  }
}

export function listProjects(db: PrismaClient, page: number, limit: number) {
  const args = { orderBy: { name: 'asc' as const }, skip: (page - 1) * limit, take: limit, include: projectInclude }
  return db.$transaction([db.project.count(), db.project.findMany(args)])
}

export async function requireProject(db: Transaction, identifier: string, writable = false): Promise<Project> {
  const row = await db.project.findUnique({ where: { id: identifier }, include: projectInclude }) ??
    await db.project.findUnique({ where: { slug: identifier }, include: projectInclude })
  if (!row) throw new ApiError(404, 'Projeto não encontrado')
  if (writable && row.status === 'archived') throw new ApiError(409, 'Projeto arquivado')
  return toProject(row)
}

export async function requireFlag(db: Transaction, id: string, writable = false): Promise<FeatureFlag> {
  const row = await db.featureFlag.findUnique({ where: { id }, include: flagInclude })
  if (!row) throw new ApiError(404, 'Flag não encontrada')
  if (writable && row.status === 'archived') throw new ApiError(409, 'Flag arquivada')
  return toFlag(row)
}

export function requireProjectEnvironment(project: Project, code: string): Environment {
  const environment = project.environments.find((item) => item.code === code)
  if (!environment) throw new ApiError(404, 'Ambiente não encontrado no projeto')
  return environment
}

export async function linkEnvironment(db: Transaction, projectId: string, environmentCode: string, key = 'demo-' + randomBytes(18).toString('hex')) {
  return db.projectEnvironment.create({
    data: {
      projectId, environmentCode,
      clientKey: { create: { publicKey: key, digest: digest(key) } },
    },
  })
}

export async function saveConfiguration(db: Transaction, flag: Pick<FeatureFlag, 'id' | 'projectId'>, code: string, config: Configuration) {
  const { rules, ...fields } = config
  const data = { ...fields, value: dbJson(config.value), offValue: dbJson(config.offValue) }
  const createRules = rules.map((rule, position) => ({ ...rule, position, value: dbJson(rule.value) }))
  await db.featureFlagConfiguration.upsert({
    where: { flagId_environmentCode: { flagId: flag.id, environmentCode: code } },
    create: { ...data, flagId: flag.id, projectId: flag.projectId, environmentCode: code, rules: { create: createRules } },
    update: { ...data, rules: { deleteMany: {}, create: createRules } },
  })
}

export function asJson(value: unknown): Json {
  return json(JSON.parse(JSON.stringify(value)))
}
