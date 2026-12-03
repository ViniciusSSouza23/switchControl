import { z } from 'zod'
import { environmentKinds, flagCategories, flagTypes, operators, matchesType, roles } from '@feature-control/shared-types'
import type { Json } from '@feature-control/shared-types'

const clean = z.string().trim().refine((text) => [...text].every((character) => {
  const code = character.charCodeAt(0)
  return code >= 32 && code !== 127 || [9, 10, 13].includes(code)
}), 'Caracteres de controle inválidos')
export const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
export const key = z.string().trim().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(64)
export const environmentCode = z.string().trim().regex(/^[A-Z][A-Z0-9_-]{1,23}$/)
export const reason = clean.pipe(z.string().min(3).max(300))
export const mutation = z.object({ reason, confirmProduction: z.boolean().optional() })
export const flagStatus = mutation.extend({ enabled: z.boolean() }).strict()
const password = z.string().min(1).max(256)
const newPassword = password.min(8, 'Use pelo menos 8 caracteres')
export const loginInput = z.object({ username: z.string().trim().min(1).max(80), password })
export const createUser = z.strictObject({
  ...loginInput.shape,
  name: clean.pipe(z.string().min(2).max(100)),
  password: newPassword,
  role: z.enum(roles),
  reason,
})
export const changePassword = z.strictObject({ currentPassword: password, newPassword }).refine(
  (input) => input.currentPassword !== input.newPassword,
  { path: ['newPassword'], message: 'Escolha uma senha diferente da atual' },
)
export const page = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})
export const projectInput = z.object({
  name: clean.pipe(z.string().min(2).max(100)),
  slug: key,
  description: clean.pipe(z.string().max(500)).default(''),
})
export const environmentInput = z.object({
  code: environmentCode, name: clean.pipe(z.string().min(2).max(80)), kind: z.enum(environmentKinds),
})
export const flagInput = z.object({
  key, name: clean.pipe(z.string().min(2).max(100)),
  description: clean.pipe(z.string().max(1000)).default(''),
  type: z.enum(flagTypes), category: z.enum(flagCategories), defaultValue: z.json(),
  owner: clean.pipe(z.string().max(100)).default(''),
  tags: z.array(clean.pipe(z.string().min(1).max(32))).max(12).default([]),
  expiresAt: z.iso.datetime({ offset: true }).nullable().default(null),
})
export const createFlag = flagInput.extend(mutation.shape).strict().refine(
  (flag) => matchesType(flag.type, flag.defaultValue),
  { path: ['defaultValue'], message: 'Valor padrão incompatível com o tipo' },
)
export const ruleInput = z.strictObject({
  attribute: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/),
  operator: z.enum(operators),
  value: z.json(),
}).refine(({ operator, value }) => {
  if (operator === 'in' || operator === 'not-in') return Array.isArray(value)
  if (operator === 'greater-than' || operator === 'less-than') return typeof value === 'number'
  return true
}, { path: ['value'], message: 'Valor incompatível com o operador' })
export const configuration = z.object({
  enabled: z.boolean(), value: z.json(), offValue: z.json(), killSwitch: z.boolean(),
  rollout: z.number().int().min(0).max(100), match: z.enum(['and', 'or']), rules: z.array(ruleInput).max(30),
})
const context = z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/), z.json())
  .refine((value) => Object.keys(value).length <= 30 && JSON.stringify(value).length <= 4096,
    'Contexto excede os limites da POC')
  .refine((value) => !Object.hasOwn(value, 'anonymousId') ||
    (typeof value.anonymousId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value.anonymousId)),
    'Use um identificador anônimo fictício')
export const evaluateInput = z.object({
  project: key, environment: environmentCode, context: context.default({}),
  keys: z.array(key).max(100).optional(),
})
export const evaluateOutput = z.object({
  project: key, environment: environmentCode, revision: z.number().int(),
  flags: z.record(z.string(), z.json()),
})
export const flagQuery = page.extend({
  q: z.string().trim().max(100).optional(), owner: z.string().trim().max(100).optional(),
  status: z.enum(['enabled', 'disabled', 'archived', 'expired']).optional(),
  category: z.enum(flagCategories).optional(), environment: environmentCode.optional(),
  sort: z.enum(['name', 'key', 'updatedAt']).default('name'),
  direction: z.enum(['asc', 'desc']).default('asc'),
})

export function json(value: unknown): Json {
  return z.json().parse(value)
}
