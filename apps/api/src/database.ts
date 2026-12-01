import { Prisma, PrismaClient } from '@prisma/client'
import { Prisma as PostgresPrisma, PrismaClient as PostgresClient } from '../generated/postgresql/index.js'
import { settings } from './config'

function postgresArguments<T>(value: T): T {
  // Custom-output Prisma clients have their own runtime and JSON-null sentinel.
  if (value === Prisma.JsonNull) return PostgresPrisma.JsonNull as T
  if (Array.isArray(value)) return value.map(postgresArguments) as T
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, postgresArguments(item)])) as T
  }
  return value
}

export function isUniqueConstraintError(error: unknown): boolean {
  return (error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof PostgresPrisma.PrismaClientKnownRequestError) && error.code === 'P2002'
}

export function createDatabaseClient(databaseUrl: string): PrismaClient {
  if (/^postgres(?:ql)?:/.test(databaseUrl)) {
    // Both clients are generated from the same models; only the connector differs.
    return new PostgresClient({ datasourceUrl: databaseUrl,
      transactionOptions: { timeout: settings.transactionTimeoutMs },
    }).$extends({
      query: { $allModels: { $allOperations: ({ args, query }) => query(postgresArguments(args)) } },
    }) as unknown as PrismaClient
  }
  // SQLite interactive transactions contend for the file lock across connections.
  const sqliteUrl = /[?&]connection_limit=/.test(databaseUrl) ? databaseUrl :
    databaseUrl + (databaseUrl.includes('?') ? '&' : '?') + 'connection_limit=1'
  return new PrismaClient({ datasourceUrl: sqliteUrl, transactionOptions: { timeout: settings.transactionTimeoutMs } })
}
