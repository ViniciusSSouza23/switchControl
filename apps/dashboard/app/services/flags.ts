import type { CurrentUser, FeatureFlag, FlagType, Json, Page, Project } from '@feature-control/shared-types'
import { hasRole, matchesType, newConfiguration, permissions } from '@feature-control/shared-types'
import { api } from './api'

export const categoryLabels = { release: 'Release', experiment: 'Experimento', operational: 'Operacional', 'kill-switch': 'Kill Switch', permission: 'Permissão' }
export const TypeDefaults: Record<FlagType, string> = { boolean: 'false', string: '', number: '0', json: '{}' }

export function configuration(flag: FeatureFlag, environment: string) {
  return flag.configurations[environment] ?? newConfiguration(flag.defaultValue)
}

export function parseValue(text: string, type: FlagType): Json {
  const value: unknown = type === 'string' ? text : JSON.parse(text)
  if (!matchesType(type, value)) throw new Error('O valor deve corresponder ao tipo ' + type + '.')
  return value
}

export function displayValue(value: Json, type: FlagType): string {
  return type === 'string' ? String(value) : JSON.stringify(value, null, 2)
}

export function decodeFlag(form: { type: FlagType; defaultValue: string; tags: string; expiresAt: string }) {
  return {
    defaultValue: parseValue(form.defaultValue, form.type),
    tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
    expiresAt: form.expiresAt ? new Date(form.expiresAt + 'T23:59:59').toISOString() : null,
  }
}

export function writableFlag(user: CurrentUser | null, project?: Project | null, flag?: FeatureFlag) {
  return hasRole(user, permissions.configureFlag) && project?.status === 'active' && flag?.status !== 'archived'
}

export async function allFlags(project: string): Promise<FeatureFlag[]> {
  const first = await api<Page<FeatureFlag>>('/projects/' + project + '/flags', { query: { limit: 100 } })
  const rows = [...first.items]
  for (let page = 2; (page - 1) * first.limit < first.total; page++) {
    rows.push(...(await api<Page<FeatureFlag>>('/projects/' + project + '/flags', { query: { limit: first.limit, page } })).items)
  }
  return rows
}
