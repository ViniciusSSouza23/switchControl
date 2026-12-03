import { z } from 'zod'
import { environmentCode, key, mutation } from '../schemas/contracts'

function codeReferences(code: string): string[] {
  const calls = /\b(?:useFeatureFlag|getBoolean|getString|getNumber|getObject)\s*\(\s*['"]([a-z][a-z0-9-]*)['"]|<FeatureFlag\b[^>]*\bname=['"]([a-z][a-z0-9-]*)['"]/g
  return Array.from(new Set(Array.from(code.matchAll(calls), (match) => match[1] || match[2])))
    .filter((reference) => key.safeParse(reference).success)
}

const github = z.object({
  provider: z.literal('github'), event: z.enum(['pr-opened', 'pr-updated', 'pr-approved', 'merged', 'release']),
  code: z.string().max(16000).default(''), version: z.string().trim().max(80).optional(),
})
const azure = z.object({
  provider: z.literal('azure-devops'), event: z.enum(['pipeline-started', 'pipeline-completed', 'deployed', 'deploy-failed']),
  environment: environmentCode, version: z.string().trim().min(1).max(80),
})
export const integrationInput = z.discriminatedUnion('provider', [github, azure])
export const integrationRequest = z.discriminatedUnion('provider', [
  github.extend(mutation.shape).strict(), azure.extend(mutation.shape).strict(),
])
export type IntegrationInput = z.output<typeof integrationInput>

export interface IntegrationAdapter<Input extends IntegrationInput> {
  normalize(input: Input): { provider: string; event: string; environmentCode?: string; version?: string; references: string[] }
}

export const githubMock: IntegrationAdapter<z.output<typeof github>> = {
  normalize: ({ provider, event, version, code }) => ({ provider, event, version, references: codeReferences(code) }),
}
export const azureMock: IntegrationAdapter<z.output<typeof azure>> = {
  normalize: ({ provider, event, version, environment }) => ({ provider, event, version, environmentCode: environment, references: [] }),
}
