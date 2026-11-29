import type { FeatureFlag, HealthFinding, Project } from '@feature-control/shared-types'
import { newConfiguration } from '@feature-control/shared-types'

const day = 86_400_000
const stable = (value: unknown) => JSON.stringify(value, (_key, entry) =>
  entry && typeof entry === 'object' && !Array.isArray(entry)
    ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
    : entry,
)

export function health(project: Project, flags: FeatureFlag[], now = Date.now()): HealthFinding[] {
  const findings: HealthFinding[] = []
  for (const flag of flags.filter((item) => item.status === 'active')) {
    const { key, expiresAt, category, owner, createdAt } = flag
    const add = (kind: HealthFinding['kind'], evidence: string) => findings.push({ flag: key, kind, evidence })
    const expiry = expiresAt ? Date.parse(expiresAt) : Infinity
    if (expiry < now) add('expired', 'Prazo encerrado em ' + expiresAt)
    else if (expiry <= now + 14 * day) add('expires-soon', 'Prazo encerra em ' + expiresAt)
    if (category === 'release' || category === 'experiment') {
      if (!owner) add('unowned', 'Flag temporária sem responsável')
      if (!expiresAt) add('no-deadline', 'Flag temporária sem prazo definido')
      if (Date.parse(createdAt) < now - 90 * day) add('old-temporary', 'Flag temporária criada há mais de 90 dias')
    }
    const states = project.environments.map(({ code }) => flag.configurations[code] ?? newConfiguration(flag.defaultValue))
    if (new Set(states.map(stable)).size > 1) add('divergence', 'Configurações distintas entre os ambientes do projeto')
    if (states.length && states.every((state) => state.enabled && !state.killSwitch && state.rollout === 100 && !state.rules.length)) {
      add('always-on', 'A configuração atual está habilitada a 100% em todos os ambientes, sem segmentação')
    }
    if (states.length && states.every((state) => !state.enabled || state.killSwitch || state.rollout === 0)) {
      add('always-off', 'A configuração atual está desabilitada, bloqueada ou com rollout zero em todos os ambientes')
    }
  }
  return findings
}
