import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

function local(path: string) {
  return fileURLToPath(new URL(path, import.meta.url))
}

export default defineConfig({
  resolve: { alias: {
    '@feature-control/core': local('./packages/feature-flags-core/src/index.ts'),
    '@feature-control/vue': local('./packages/feature-flags-vue/src/index.ts'),
  } },
  test: { include: ['apps/**/test/**/*.test.ts', 'packages/**/test/**/*.test.ts'], testTimeout: 15000 },
})
