export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type EvaluationContext = { anonymousId?: string; [attribute: string]: Json | undefined }

export const flagTypes = ['boolean', 'string', 'number', 'json'] as const
export const flagCategories = ['release', 'experiment', 'operational', 'kill-switch', 'permission'] as const
export const operators = ['equals', 'not-equals', 'contains', 'in', 'not-in', 'greater-than', 'less-than'] as const
export const environmentKinds = ['development', 'quality', 'production'] as const
export const roles = ['administrator', 'tech-lead', 'developer', 'qa', 'viewer'] as const

export type FlagType = (typeof flagTypes)[number]
export type FlagCategory = (typeof flagCategories)[number]
export type Operator = (typeof operators)[number]
export type EnvironmentKind = (typeof environmentKinds)[number]
export type Role = (typeof roles)[number]

export const permissions = {
  createProject: ['administrator', 'developer'],
  createFlag: ['administrator', 'tech-lead', 'developer'],
  createEnvironment: ['administrator', 'tech-lead', 'developer'],
  configureFlag: ['administrator', 'tech-lead'],
  viewReportsAndAudit: ['administrator'],
  manageUsers: ['administrator'],
} as const satisfies Record<string, readonly Role[]>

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
  actor: string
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

export function hasRole(user: CurrentUser | undefined | null, allowed: readonly Role[]): boolean {
  return !!user && allowed.includes(user.role)
}

export function mayWriteEnvironment(user: CurrentUser | undefined | null, environment: Environment): boolean {
  if (!user) return false
  if (user.role === 'administrator') return true
  if (user.environmentCodes && !user.environmentCodes.includes(environment.code)) return false
  return user.role === 'tech-lead' ||
    (user.role === 'developer' && environment.kind === 'development') ||
    (user.role === 'qa' && environment.kind === 'quality')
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
