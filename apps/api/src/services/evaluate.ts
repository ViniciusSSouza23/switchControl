import type { PrismaClient } from '@prisma/client'
import type { EvaluationContext, EvaluationResult, Json } from '@feature-control/shared-types'
import { evaluateFlag } from '../domain/evaluation'
import { ApiError } from '../domain/errors'
import { toConfiguration } from '../repositories/flags'
import { digest } from '../providers/auth'
import { json } from '../schemas/contracts'

export function evaluate(
  db: PrismaClient, publicKey: string | undefined, project: string, environment: string,
  context: EvaluationContext, keys?: string[],
): Promise<EvaluationResult> {
  if (!publicKey || publicKey.length > 150) throw new ApiError(401, 'Client key ausente ou inválida')
  return db.$transaction(async (tx) => {
    const key = await tx.clientKey.findUnique({
      where: { digest: digest(publicKey) },
      include: { environment: { include: { project: true } } },
    })
    const row = key?.environment.project
    if (!row || row.slug !== project || key.environmentCode !== environment || row.status !== 'active' || key.environment.archived) {
      throw new ApiError(403, 'Client key fora do escopo solicitado')
    }
    const rows = await tx.featureFlag.findMany({
      where: { projectId: row.id, key: keys ? { in: keys } : undefined },
      include: { configurations: { where: { environmentCode: environment }, include: { rules: { orderBy: { position: 'asc' } } } } },
    })
    const flags: Record<string, Json> = Object.create(null)
    for (const flag of rows) {
      const config = flag.configurations[0]
      const value = evaluateFlag({
        key: flag.key, status: flag.status, defaultValue: json(flag.defaultValue),
        configuration: config ? toConfiguration(config) : undefined,
      }, project, environment, context)
      if (value !== undefined) flags[flag.key] = value
    }
    return { project, environment, revision: row.revision, flags }
  })
}
