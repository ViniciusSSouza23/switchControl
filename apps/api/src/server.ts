import { createApp } from './app'
import { settings } from './config'

const app = await createApp({ logger: true })
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch((error) => { app.log.error(error); process.exitCode = 1 }) })
}
try {
  await app.listen({ host: settings.host, port: settings.port })
} catch (error) {
  app.log.error(error)
  await app.close()
  process.exitCode = 1
}
