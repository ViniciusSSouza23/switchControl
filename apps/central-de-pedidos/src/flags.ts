import { createFeatureFlags } from '@feature-control/vue'

export const environment = import.meta.env.VITE_FLAGS_ENVIRONMENT || 'UAT3'
const clientKey = import.meta.env.VITE_FLAGS_CLIENT_KEY?.trim()
export const configured = Boolean(clientKey)

export const flags = createFeatureFlags({
  apiUrl: import.meta.env.VITE_FLAGS_API_URL || '/flags-api',
  project: import.meta.env.VITE_FLAGS_PROJECT || 'central-de-pedidos',
  environment,
  clientKey,
  context: { channel: 'web' },
  refreshInterval: 2000,
  requestTimeout: 3000,
  cacheTtl: 30000,
  retries: 0,
}, { start: configured })
