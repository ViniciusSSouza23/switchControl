import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '')

  return {
    plugins: [vue()],
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      proxy: {
        '^/flags-api/api/v1/evaluate$': {
          target: env.FLAGS_PROXY_TARGET || 'http://127.0.0.1:4100',
          changeOrigin: true,
          rewrite: () => '/api/v1/evaluate',
          // The browser calls its own origin. Vite sends the upstream request server to server.
          configure(proxy) {
            proxy.on('proxyReq', (request) => {
              request.removeHeader('origin')
              request.removeHeader('cookie')
              request.removeHeader('authorization')
            })
          },
        },
      },
    },
  }
})
