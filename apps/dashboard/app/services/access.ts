import { hasRole, permissions } from '@feature-control/shared-types'
import type { CurrentUser, Role } from '@feature-control/shared-types'

export const roleLabels: Record<Role, string> = {
  administrator: 'Administrador',
  'tech-lead': 'Liderança técnica',
  developer: 'Desenvolvimento',
  qa: 'Qualidade',
  viewer: 'Consulta',
}

export function homePath(user: CurrentUser | null) {
  return hasRole(user, permissions.viewReportsAndAudit) ? '/dashboard' : '/projects'
}

export function canOpenPage(user: CurrentUser | null, path: string) {
  if (path === '/users') return hasRole(user, permissions.manageUsers)
  return !/^\/(dashboard|audit)(\/|$)/.test(path) || hasRole(user, permissions.viewReportsAndAudit)
}
