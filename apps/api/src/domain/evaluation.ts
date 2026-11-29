import { createHash } from 'node:crypto'
import type { Configuration, EvaluationContext, Json, Rule } from '@feature-control/shared-types'

export interface EvaluationFlag {
  key: string
  status: string
  defaultValue: Json
  configuration?: Configuration
}

function equal(left: Json, right: Json): boolean {
  if (left === right) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => equal(value, right[index]))
  }
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]))
}

export function matchesRule(rule: Rule, context: EvaluationContext): boolean {
  const actual = Object.hasOwn(context, rule.attribute) ? context[rule.attribute] : undefined
  if (actual === undefined) return false
  const expected = rule.value
  switch (rule.operator) {
    case 'equals': return equal(actual, expected)
    case 'not-equals': return !equal(actual, expected)
    case 'contains': return typeof actual === 'string' && typeof expected === 'string'
      ? actual.includes(expected)
      : Array.isArray(actual) && actual.some((value) => equal(value, expected))
    case 'in': return Array.isArray(expected) && expected.some((value) => equal(actual, value))
    case 'not-in': return Array.isArray(expected) && expected.every((value) => !equal(actual, value))
    case 'greater-than': return typeof actual === 'number' && typeof expected === 'number' && actual > expected
    case 'less-than': return typeof actual === 'number' && typeof expected === 'number' && actual < expected
  }
}

export function rolloutBucket(project: string, environment: string, key: string, anonymousId: string): number {
  const hash = createHash('sha256').update(JSON.stringify([key, project, environment, anonymousId])).digest()
  return (hash.readUInt32BE(0) / 2 ** 32) * 100
}

export function evaluateFlag(
  flag: EvaluationFlag | undefined,
  project: string,
  environment: string,
  context: EvaluationContext,
): Json | undefined {
  if (!flag) return undefined
  if (flag.status === 'archived') return flag.defaultValue
  const config = flag.configuration
  if (!config) return flag.defaultValue
  if (config.killSwitch || !config.enabled) return config.offValue
  if (config.rules.length) {
    const passes = config.match === 'and'
      ? config.rules.every((rule) => matchesRule(rule, context))
      : config.rules.some((rule) => matchesRule(rule, context))
    if (!passes) return flag.defaultValue
  }
  if (config.rollout === 0) return flag.defaultValue
  if (config.rollout < 100 && (!context.anonymousId ||
    rolloutBucket(project, environment, flag.key, context.anonymousId) >= config.rollout)) {
    return flag.defaultValue
  }
  return config.value
}
