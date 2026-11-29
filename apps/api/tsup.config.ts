import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  outExtension: () => ({ js: '.mjs' }),
  noExternal: ['@feature-control/shared-types'],
  clean: true,
  target: 'node22',
})
