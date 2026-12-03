import { describe, expect, it } from 'vitest'
import { hasAllPermissions, hasAnyPermission, hasPermission, mayWriteEnvironment, permissions, permissionsForRole } from '../src'
import type { CurrentUser, Role } from '../src'

// Each column follows the public permission list, including all administrative grants.
const matrix: Record<Role, number[]> = {
  ADMIN:     [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  TECH_LEAD: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  DEVELOPER: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
  QA:        [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
  VIEWER:    [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
}

describe.each(Object.entries(matrix))('%s', (role, expected) => {
  it.each(permissions.map((permission, index) => ({ permission, allowed: !!expected[index] })))('$permission = $allowed', ({ permission, allowed }) => {
    expect(hasPermission({ role: role as Role }, permission)).toBe(allowed)
  })
})

it('nega sessões ausentes, perfis desconhecidos e permissões recebidas do cliente', () => {
  expect(permissionsForRole('__proto__')).toEqual([])
  expect(hasPermission(null, 'flags:read')).toBe(false)
  expect(hasPermission({ role: 'invalid' as Role }, 'flags:read')).toBe(false)
  expect(hasPermission({ role: 'VIEWER', permissions } as CurrentUser, 'users:manage')).toBe(false)
  expect(hasAnyPermission({ role: 'QA' }, ['flags:update', 'flags:toggle'])).toBe(true)
  expect(hasAllPermissions({ role: 'QA' }, ['flags:update', 'flags:toggle'])).toBe(false)
  expect(hasAnyPermission(null, [])).toBe(false)
  expect(hasAllPermissions(null, [])).toBe(false)
})

it('permite todos os tipos de ambiente e preserva escopos explícitos', () => {
  const user: CurrentUser = { username: 'qa', name: 'QA', role: 'QA', permissions: permissionsForRole('QA'), environmentCodes: null }
  const production = { code: 'PROD', name: 'Produção', kind: 'production' as const }
  expect(mayWriteEnvironment(user, production)).toBe(true)
  expect(mayWriteEnvironment({ ...user, environmentCodes: ['UAT3'] }, production)).toBe(false)
  expect(mayWriteEnvironment({ ...user, environmentCodes: [] }, production)).toBe(false)
  expect(mayWriteEnvironment(user, production, 'flags:update')).toBe(false)
  expect(mayWriteEnvironment({ ...user, role: 'VIEWER' }, production)).toBe(false)
  expect(mayWriteEnvironment({ ...user, role: 'DEVELOPER' }, production, 'flags:update')).toBe(true)
})
