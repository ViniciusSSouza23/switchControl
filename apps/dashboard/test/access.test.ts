import { expect, it } from 'vitest'
import { roles, permissionsForRole } from '@feature-control/shared-types'
import type { CurrentUser } from '@feature-control/shared-types'
import { canOpenPage, homePath } from '../app/services/access'

it.each(roles)('valida URLs diretas para %s', (role) => {
  const user: CurrentUser = { username: 'user', name: 'User', role, permissions: permissionsForRole(role), environmentCodes: null }
  const audit = ['ADMIN', 'TECH_LEAD'].includes(role)
  for (const url of ['/audit', '/Audit/', '/%61udit', '/dashboard']) expect(canOpenPage(user, url), url).toBe(audit)
  for (const url of ['/users', '/Users/', '/users/one']) expect(canOpenPage(user, url), url).toBe(role === 'ADMIN')
  for (const url of ['/projects', '/projects/demo/flags', '/projects/demo/environments', '/settings']) expect(canOpenPage(user, url), url).toBe(true)
  expect(homePath(user)).toBe(audit ? '/dashboard' : '/projects')
  expect(canOpenPage(user, '/unknown')).toBe(false)
})

it('bloqueia todas as páginas protegidas sem sessão', () => {
  for (const url of ['/users', '/audit', '/dashboard', '/projects/demo/flags', '/settings']) expect(canOpenPage(null, url)).toBe(false)
  expect(canOpenPage(null, '/login')).toBe(true)
})
