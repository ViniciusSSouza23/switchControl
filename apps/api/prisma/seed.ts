import { defaultEnvironments, newConfiguration, roles } from '@feature-control/shared-types'
import type { Configuration, FeatureFlag } from '@feature-control/shared-types'
import { settings } from '../src/config'
import { createDatabaseClient } from '../src/database'
import { hashPassword } from '../src/providers/auth'
import { dbJson, linkEnvironment, saveConfiguration } from '../src/repositories/flags'

const db = createDatabaseClient(settings.databaseUrl)
const projects = [
  ['ecommerce', 'E-commerce Core'], ['migracao-v2', 'Migração V2'], ['portabilidade', 'Portabilidade'],
  ['aquisicao', 'Aquisição'], ['trifurcacao', 'Trifurcação'], ['tim-negocia', 'TIM Negocia'],
]
const users = [
  ['admin', 'Administrador', 'ADMIN'], ['lead', 'Liderança técnica', 'TECH_LEAD'],
  ['dev', 'Desenvolvimento', 'DEVELOPER'], ['qa', 'Qualidade', 'QA'], ['viewer', 'Consulta', 'VIEWER'],
]
type SeedFlag = Pick<FeatureFlag, 'key' | 'name' | 'type' | 'category' | 'defaultValue'> &
  { configurations?: Record<string, Partial<Configuration>> }

const flags: SeedFlag[] = [
  { key: 'new-checkout', name: 'Novo checkout', type: 'boolean', category: 'release', defaultValue: false,
    configurations: { ST1: { enabled: true }, UAT3: { enabled: true, rollout: 50 } } },
  { key: 'bemobi-payment', name: 'Pagamento Bemobi', type: 'boolean', category: 'release', defaultValue: false,
    configurations: { ST1: { enabled: true }, ST2: { enabled: true } } },
  { key: 'face-match', name: 'Validação facial', type: 'boolean', category: 'release', defaultValue: false,
    configurations: { ST1: { enabled: true }, UAT1: { enabled: true } } },
  { key: 'automatic-debit', name: 'Débito automático', type: 'boolean', category: 'operational', defaultValue: false },
  { key: 'new-portability-flow', name: 'Nova portabilidade', type: 'boolean', category: 'experiment', defaultValue: false,
    configurations: { UAT3: { enabled: true, rules: [
      { attribute: 'segment', operator: 'equals', value: 'postpaid' },
      { attribute: 'channel', operator: 'in', value: ['web', 'app'] },
    ] } } },
  { key: 'promo-banner', name: 'Banner promocional', type: 'boolean', category: 'kill-switch', defaultValue: false,
    configurations: { UAT3: { enabled: true }, PROD: { enabled: true } } },
  { key: 'max-installments', name: 'Máximo de parcelas', type: 'number', category: 'operational', defaultValue: 6,
    configurations: { UAT3: { enabled: true, value: 12 } } },
  { key: 'payment-provider', name: 'Provedor de pagamento', type: 'string', category: 'operational', defaultValue: 'legacy',
    configurations: { ST1: { enabled: true, value: 'bemobi' } } },
  { key: 'checkout-config', name: 'Configuração de ofertas', type: 'json', category: 'experiment', defaultValue: { plan: 'Plano Essencial', price: 49.9 },
    configurations: { UAT3: { enabled: true, value: { plan: 'Plano Conecta', price: 59.9 } } } },
]

try {
  await db.$transaction(async (tx) => {
    for (const id of roles) await tx.role.upsert({ where: { id }, create: { id }, update: {} })
    // Demo identities belong only to a new installation. Never add an administrator
    // to an existing user catalog as a side effect of setup or migration.
    if (await tx.user.count() === 0) {
      for (const [username, name, roleId] of users) {
        await tx.user.create({ data: { username, name, roleId, passwordHash: hashPassword(process.env.DEMO_PASSWORD || 'demo-flags') } })
      }
    }
    for (const environment of defaultEnvironments) {
      await tx.environment.upsert({ where: { code: environment.code }, create: environment, update: {} })
    }
    // Seed example projects only into an empty catalog.
    if (await tx.project.count() > 0) return

    for (const [slug, name] of projects) {
      const project = await tx.project.create({ data: { id: 'demo-' + slug, slug, name, description: 'Projeto fictício da plataforma', revision: 1 } })
      for (const { code } of defaultEnvironments) await linkEnvironment(tx, project.id, code, ['demo', slug, code].join('-'))
      for (const item of slug === 'ecommerce' ? flags : flags.filter(({ key }) => key === 'promo-banner' || key === 'new-portability-flow')) {
        const { configurations, ...flag } = item
        const row = await tx.featureFlag.create({ data: { ...flag, projectId: project.id, owner: 'Equipe demo', tags: ['demo'], defaultValue: dbJson(flag.defaultValue) } })
        for (const { code } of defaultEnvironments) {
          const snapshot = { ...newConfiguration(flag.defaultValue), ...configurations?.[code] }
          if (configurations?.[code]) await saveConfiguration(tx, row, code, snapshot)
          await tx.flagRevision.create({ data: { flagId: row.id, projectId: project.id, environmentCode: code, revision: 1, snapshot: dbJson(snapshot) } })
        }
      }
    }
  }, { timeout: 120000 })
} finally {
  await db.$disconnect()
}
