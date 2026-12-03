export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type EvaluationContext = { anonymousId?: string; [attribute: string]: Json | undefined }

export const flagTypes = ['boolean', 'string', 'number', 'json'] as const
export const flagCategories = ['release', 'experiment', 'operational', 'kill-switch', 'permission'] as const
export const operators = ['equals', 'not-equals', 'contains', 'in', 'not-in', 'greater-than', 'less-than'] as const
export const environmentKinds = ['development', 'quality', 'production'] as const
export const roles = ['ADMIN', 'TECH_LEAD', 'DEVELOPER', 'QA', 'VIEWER'] as const

export type FlagType = (typeof flagTypes)[number]
export type FlagCategory = (typeof flagCategories)[number]
export type Operator = (typeof operators)[number]
export type EnvironmentKind = (typeof environmentKinds)[number]
export type Role = (typeof roles)[number]

export const permissions = [
  'projects:read', 'projects:create', 'projects:update', 'projects:delete',
  'environments:read', 'environments:create', 'environments:update', 'environments:delete',
  'flags:read', 'flags:create', 'flags:update', 'flags:delete', 'flags:toggle',
  'audit:read', 'users:manage', 'roles:manage', 'settings:manage', 'integrations:manage',
] as const
export type Permission = (typeof permissions)[number]
const readPermissions = ['projects:read', 'environments:read', 'flags:read'] as const
const operationalPermissions = permissions.filter((permission) =>
  permission.startsWith('projects:') || permission.startsWith('environments:') || permission.startsWith('flags:'))
export const rolePermissions: Readonly<Record<Role, readonly Permission[]>> = {
  ADMIN: permissions,
  TECH_LEAD: [...operationalPermissions, 'audit:read'],
  DEVELOPER: operationalPermissions,
  QA: [...readPermissions, 'flags:toggle'],
  VIEWER: readPermissions,
}

export function permissionsForRole(role: unknown): readonly Permission[] {
  return typeof role === 'string' && Object.hasOwn(rolePermissions, role) ? rolePermissions[role as Role] : []
}

export function hasPermission(user: Pick<CurrentUser, 'role'> | null | undefined, permission: Permission): boolean {
  return permissionsForRole(user?.role).includes(permission)
}

export function hasAnyPermission(user: Pick<CurrentUser, 'role'> | null | undefined, required: readonly Permission[]): boolean {
  return required.some((permission) => hasPermission(user, permission))
}

export function hasAllPermissions(user: Pick<CurrentUser, 'role'> | null | undefined, required: readonly Permission[]): boolean {
  return !!user && permissionsForRole(user.role).length > 0 && required.every((permission) => hasPermission(user, permission))
}

export interface EvaluationResult {
  project: string
  environment: string
  revision: number
  flags: Record<string, Json>
}

export interface Environment {
  code: string
  name: string
  kind: EnvironmentKind
}

export interface Project {
  id: string
  name: string
  slug: string
  description: string
  status: 'active' | 'archived'
  revision: number
  createdAt: string
  updatedAt: string
  environments: Environment[]
  flagCount: number
}

export interface Rule {
  attribute: string
  operator: Operator
  value: Json
}

export interface Configuration {
  enabled: boolean
  value: Json
  offValue: Json
  killSwitch: boolean
  rollout: number
  match: 'and' | 'or'
  rules: Rule[]
}

export interface FeatureFlag {
  id: string
  projectId: string
  key: string
  name: string
  description: string
  type: FlagType
  category: FlagCategory
  defaultValue: Json
  owner: string
  tags: string[]
  status: 'active' | 'archived'
  expiresAt: string | null
  createdAt: string
  updatedAt: string
  configurations: Record<string, Configuration>
}

export interface AuditEvent {
  id: string
  userId: string | null
  actor: string
  actorRole: Role | null
  resourceType: string | null
  resourceId: string | null
  projectId: string | null
  project: { name: string; slug: string } | null
  flagId: string | null
  flag: { key: string } | null
  environmentCode: string | null
  operation: string
  before: Json
  after: Json
  reason: string
  revision: number | null
  createdAt: string
}

export interface FlagRevision {
  id: string
  environmentCode: string
  revision: number
  snapshot: Configuration
  createdAt: string
}

export interface CurrentUser {
  username: string
  name: string
  role: Role
  permissions: readonly Permission[]
  environmentCodes: string[] | null
}

export interface UserAccount extends CurrentUser {
  id: string
}

export interface Page<T> {
  items: T[]
  page: number
  limit: number
  total: number
}

export interface HealthFinding {
  flag: string
  kind: 'expired' | 'expires-soon' | 'unowned' | 'no-deadline' | 'old-temporary' | 'always-on' | 'always-off' | 'divergence'
  evidence: string
}

export const defaultEnvironments: Environment[] = [
  ...[1, 2, 3].map((n) => ({ code: 'ST' + n, name: 'Desenvolvimento ' + n, kind: 'development' as const })),
  ...[1, 2, 3, 4].map((n) => ({ code: 'UAT' + n, name: 'Homologação ' + n, kind: 'quality' as const })),
  { code: 'PROD', name: 'Produção', kind: 'production' },
]

export function newConfiguration(value: Json): Configuration {
  return { enabled: false, killSwitch: false, value: typeof value === 'boolean' ? true : value, offValue: value, rollout: 100, match: 'and', rules: [] }
}

export function mayAccessEnvironment(user: CurrentUser | undefined | null, environment: Environment): boolean {
  if (!user) return false
  return hasPermission(user, 'settings:manage') || user.environmentCodes === null || user.environmentCodes.includes(environment.code)
}

export function mayWriteEnvironment(user: CurrentUser | undefined | null, environment: Environment, permission: Permission = 'flags:toggle'): boolean {
  return hasPermission(user, permission) && mayAccessEnvironment(user, environment)
}

export function isJson(value: unknown): value is Json {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJson)
  return typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.values(value).every(isJson)
}

export function matchesType(type: FlagType, value: unknown): value is Json {
  return type === 'json' ? isJson(value) : typeof value === type && isJson(value)
}
