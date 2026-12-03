import { defineConfig } from '@playwright/test'
const dashboard = 'http://127.0.0.1:4300'
const api = 'http://127.0.0.1:4410'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 40_000,
  use: { baseURL: dashboard, trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined } },
  webServer: [
    {
      command: 'pnpm db:setup && pnpm --filter @feature-control/api start',
      env: { DATABASE_URL: 'file:./playwright-' + process.pid + '.db', API_PORT: '4410', API_HOST: '127.0.0.1',
        CORS_ORIGINS: dashboard, DEMO_PASSWORD: 'demo-flags', API_RATE_LIMIT_MAX: '2000', API_LOGIN_RATE_LIMIT_MAX: '100' },
      url: api + '/ready', timeout: 90_000, reuseExistingServer: false,
    },
    {
      command: 'node apps/dashboard/.output/server/index.mjs',
      env: { NITRO_HOST: '127.0.0.1', NITRO_PORT: '4300', NUXT_API_URL: api },
      url: dashboard + '/login', timeout: 60_000, reuseExistingServer: false,
    },
  ],
})
