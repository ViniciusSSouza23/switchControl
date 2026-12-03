import { hasPermission } from '@feature-control/shared-types'
import type { CurrentUser, Role } from '@feature-control/shared-types'

export const roleLabels: Record<Role, string> = {
  ADMIN: 'Administrador',
  TECH_LEAD: 'Liderança técnica',
  DEVELOPER: 'Desenvolvimento',
  QA: 'Qualidade',
  VIEWER: 'Consulta',
}

export function homePath(user: CurrentUser | null) {
  return hasPermission(user, 'audit:read') ? '/dashboard' : '/projects'
}

export function canOpenPage(user: CurrentUser | null, path: string) {
  const normalized = decodeURI(path).toLowerCase().replace(/\/+$/, '') || '/'
  if (normalized === '/login') return true
  if (!user) return false
  if (/^\/users(\/|$)/.test(normalized)) return hasPermission(user, 'users:manage')
  if (/^\/(dashboard|audit)(\/|$)/.test(normalized)) return hasPermission(user, 'audit:read')
  if (/^\/projects(?:\/[^/]+)?\/environments$/.test(normalized)) return hasPermission(user, 'environments:read')
  if (/^\/projects\/[^/]+\/(flags|compare)(\/|$)/.test(normalized)) return hasPermission(user, 'flags:read')
  if (/^\/projects(\/|$)/.test(normalized)) return hasPermission(user, 'projects:read')
  return normalized === '/settings' || normalized === '/'
}
