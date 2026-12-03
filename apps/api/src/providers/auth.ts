import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { PrismaClient, User } from '@prisma/client'
import { roles, mayAccessEnvironment, hasPermission, permissionsForRole } from '@feature-control/shared-types'
import type { Environment, Permission, UserAccount } from '@feature-control/shared-types'
import { ApiError } from '../domain/errors'

export const sessionAge = 8 * 60 * 60
export type Actor = UserAccount

export function digest(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

function verifyPassword(password: string, hash: string): boolean {
  const [salt, encoded] = hash.split(':')
  const stored = Buffer.from(encoded, 'hex')
  const derived = scryptSync(password, salt, 64)
  return stored.length === derived.length && timingSafeEqual(stored, derived)
}

export function toAccount(user: Pick<User, 'id' | 'username' | 'name' | 'roleId' | 'environmentCodes'>): UserAccount {
  const role = roles.find((item) => item === user.roleId)
  if (!role) throw new ApiError(403, 'Perfil inválido')
  const codes = Array.isArray(user.environmentCodes) ? user.environmentCodes.filter((code) => typeof code === 'string') : null
  return { id: user.id, username: user.username, name: user.name, role, permissions: permissionsForRole(role), environmentCodes: codes }
}

export interface IdentityProvider {
  login(username: string, password: string): Promise<{ user: Actor; token: string }>
  authenticate(token: string | undefined): Promise<Actor>
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<string>
}

export function createLocalIdentity(db: PrismaClient, secret = process.env.SESSION_SECRET || randomBytes(32).toString('hex')): IdentityProvider {
  const dummy = hashPassword(randomBytes(32).toString('hex'))
  function sign(data: string): string {
    return createHmac('sha256', secret).update(data).digest('base64url')
  }
  function issueToken(id: string, version: number): string {
    const parts = [id, String(Math.floor(Date.now() / 1000 + sessionAge))]
    if (version !== 0) parts.push(String(version))
    const data = parts.join('.')
    return data + '.' + sign(data)
  }
  return {
    async login(username, password) {
      const user = await db.user.findUnique({ where: { username } })
      if (!verifyPassword(password, user?.passwordHash ?? dummy) || !user) {
        throw new ApiError(401, 'Usuário ou senha inválidos')
      }
      return { user: toAccount(user), token: issueToken(user.id, user.sessionVersion) }
    },
    async authenticate(token) {
      const parts = token?.split('.') ?? []
      const signature = parts.pop()
      const [id, expiry, version = '0'] = parts
      if (!id || !expiry || !signature || parts.length > 3 || !/^\d+$/.test(expiry) || Number(expiry) <= Date.now() / 1000) {
        throw new ApiError(401, 'Sessão ausente ou expirada')
      }
      const expected = Buffer.from(sign(parts.join('.')))
      const received = Buffer.from(signature)
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
        throw new ApiError(401, 'Sessão inválida')
      }
      const user = await db.user.findUnique({ where: { id } })
      if (!user || String(user.sessionVersion) !== version) throw new ApiError(401, 'Sessão inválida')
      return toAccount(user)
    },
    async changePassword(userId, currentPassword, newPassword) {
      const user = await db.user.findUnique({ where: { id: userId } })
      if (!user || !verifyPassword(currentPassword, user.passwordHash)) throw new ApiError(400, 'Senha atual incorreta')

      await db.$transaction(async (tx) => {
        const result = await tx.user.updateMany({
          where: { id: userId, passwordHash: user.passwordHash, sessionVersion: user.sessionVersion },
          data: { passwordHash: hashPassword(newPassword), sessionVersion: { increment: 1 } },
        })
        if (result.count === 0) throw new ApiError(409, 'A senha já foi alterada. Entre novamente para continuar.')
        await tx.auditLog.create({ data: {
          userId, actor: user.username, actorRole: toAccount(user).role, resourceType: 'user', resourceId: userId,
          operation: 'user.password-changed', reason: 'Alteração da própria senha', before: {}, after: {},
        } })
      })
      return issueToken(userId, user.sessionVersion + 1)
    },
  }
}

export function requirePermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor, permission)) throw new ApiError(403, 'Perfil sem permissão para esta operação')
}

export function requireEnvironment(actor: Actor, environment: Environment): void {
  if (!mayAccessEnvironment(actor, environment)) throw new ApiError(403, 'Perfil sem permissão neste ambiente')
}

export function confirmProduction(environment: Environment, confirmed?: boolean): void {
  if (environment.kind === 'production' && confirmed !== true) {
    throw new ApiError(400, 'Confirme a operação de produção e informe o motivo')
  }
}
