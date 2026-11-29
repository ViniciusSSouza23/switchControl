export default defineNuxtConfig({
  compatibilityDate: '2025-09-01',
  ssr: false,
  devtools: { enabled: false },
  modules: ['@pinia/nuxt', '@nuxt/icon', '@nuxtjs/color-mode', '@element-plus/nuxt'],
  elementPlus: { defaultLocale: 'pt-br', importStyle: false, icon: false, globalConfig: { size: 'large' } },
  css: ['element-plus/theme-chalk/dark/css-vars.css', '~/assets/main.scss'],
  typescript: { tsConfig: { compilerOptions: { types: ['element-plus/global'] } } },
  colorMode: { classSuffix: '' },
  icon: {
    provider: 'server',
    fallbackToApi: false,
    clientBundle: { scan: true },
    serverBundle: { collections: ['lucide'] },
  },
  runtimeConfig: {
    apiUrl: 'http://localhost:4100',
  },
  app: { head: { title: 'Switch Control', htmlAttrs: { lang: 'pt-BR' } } },
})
