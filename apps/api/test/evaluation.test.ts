import { describe, expect, it } from 'vitest'
import { defaultEnvironments, mayWriteEnvironment, newConfiguration, permissionsForRole } from '@feature-control/shared-types'
import type { CurrentUser } from '@feature-control/shared-types'
import { evaluateFlag, matchesRule, rolloutBucket } from '../src/domain/evaluation'

describe('avaliação', () => {
  const flag = { key: 'demo', status: 'active', defaultValue: false, configuration: { ...newConfiguration(false), enabled: true } }
  it('distingue ausência, arquivo, ambiente sem configuração e estados explícitos', () => {
    expect(evaluateFlag(undefined, 'ecommerce', 'ST1', {})).toBeUndefined()
    expect(evaluateFlag({ ...flag, status: 'archived' }, 'ecommerce', 'ST1', {})).toBe(false)
    expect(evaluateFlag({ ...flag, configuration: undefined }, 'ecommerce', 'ST2', {})).toBe(false)
    expect(evaluateFlag(flag, 'ecommerce', 'ST1', {})).toBe(true)
    expect(evaluateFlag({ ...flag, configuration: { ...flag.configuration, value: { plan: 'demo' } } }, 'ecommerce', 'ST1', {})).toEqual({ plan: 'demo' })
  })
  it('aplica Kill Switch antes de regras e rollout', () => {
    const configuration = { ...flag.configuration, killSwitch: true, offValue: 'off', rollout: 0 }
    expect(evaluateFlag({ ...flag, configuration }, 'ecommerce', 'ST1', {})).toBe('off')
  })
  it('combina regras e aplica rollout determinístico', () => {
    const rules = [{ attribute: 'segment', operator: 'equals' as const, value: 'postpaid' },
      { attribute: 'score', operator: 'greater-than' as const, value: 10 }]
    const context = { anonymousId: 'demo-1', segment: 'postpaid', score: 2 }
    const bucket = rolloutBucket('ecommerce', 'ST1', flag.key, context.anonymousId)
    expect(bucket).toBe(rolloutBucket('ecommerce', 'ST1', flag.key, context.anonymousId))
    expect(bucket).not.toBe(rolloutBucket('ecommerce', 'ST2', flag.key, context.anonymousId))
    expect(matchesRule(rules[1], context)).toBe(false)
    expect(evaluateFlag({ ...flag, configuration: { ...flag.configuration, rules, match: 'and' } }, 'ecommerce', 'ST1', context)).toBe(false)
    expect(evaluateFlag({ ...flag, configuration: { ...flag.configuration, rules, match: 'or' } }, 'ecommerce', 'ST1', context)).toBe(true)
    expect(evaluateFlag({ ...flag, configuration: { ...flag.configuration, rollout: 50 } }, 'ecommerce', 'ST1', context)).toBe(bucket < 50)
  })
})

it('limita perfis e escopos administrativos', () => {
  const developer: CurrentUser = { username: 'dev', name: 'Dev', role: 'DEVELOPER', permissions: permissionsForRole('DEVELOPER'), environmentCodes: ['ST1'] }
  expect(mayWriteEnvironment(developer, defaultEnvironments[0])).toBe(true)
  expect(mayWriteEnvironment(developer, defaultEnvironments[1])).toBe(false)
  expect(mayWriteEnvironment(developer, defaultEnvironments.at(-1)!)).toBe(false)
})
