import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  outExtension: () => ({ js: '.mjs' }),
  noExternal: ['@feature-control/shared-types'],
  external: ['../generated/postgresql/index.js'],
  clean: true,
  target: 'node22',
})
