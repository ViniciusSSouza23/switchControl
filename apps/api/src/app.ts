import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import type { PrismaClient } from '@prisma/client'
import { ZodError } from 'zod'
import { settings } from './config'
import { createDatabaseClient, isUniqueConstraintError } from './database'
import { ApiError } from './domain/errors'
import { registerRoutes } from './routes'

export async function createApp(options: { db?: PrismaClient; logger?: boolean } = {}) {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 64 * 1024 })
  const db = options.db ?? createDatabaseClient(settings.databaseUrl)
  if (!options.db) app.addHook('onClose', () => db.$disconnect())
  await app.register(cookie)
  await app.register(cors, { origin: settings.origins, credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'] })
  await app.register(rateLimit, { max: settings.rateLimitMax, timeWindow: '1 minute' })
  await app.register(swagger, { openapi: {
    openapi: '3.1.0',
    info: { title: 'Switch Control', version: '1.0.0' },
    components: { securitySchemes: {
      session: { type: 'apiKey', in: 'cookie', name: 'feature_control_session' },
      clientKey: { type: 'apiKey', in: 'header', name: 'x-client-key' },
    } },
  } })
  await app.register(swaggerUi, { routePrefix: '/docs' })
  app.addHook('onRequest', async (request) => {
    if (request.url.startsWith('/api/')) {
      const origin = request.headers.origin
      if (origin && !settings.origins.includes(origin) && !['GET', 'OPTIONS'].includes(request.method)) {
        throw new ApiError(403, 'Origem não autorizada')
      }
    }
  })
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ message: 'Dados inválidos', issues: error.issues.map(({ path, message }) => ({ path, message })) })
    }
    if (error instanceof ApiError) return reply.code(error.statusCode).send({ message: error.message })
    if (isUniqueConstraintError(error)) {
      return reply.code(409).send({ message: 'Já existe um registro com essa chave' })
    }
    const status = typeof error === 'object' && error && 'statusCode' in error ? Number(error.statusCode) : 500
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ message: status === 429 ? 'Limite de requisições excedido' : 'Requisição inválida' })
    }
    request.log.error({ err: error }, 'Erro ao processar requisição')
    return reply.code(500).send({ message: 'Erro interno' })
  })
  registerRoutes(app, db)
  return app
}
