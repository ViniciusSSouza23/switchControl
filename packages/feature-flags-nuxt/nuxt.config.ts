import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  compatibilityDate: '2025-09-01',
  modules: ['./src/module'],
  devtools: { enabled: false },
})
