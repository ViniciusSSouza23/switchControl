import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'
import vue from 'eslint-plugin-vue'

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.nuxt/**', '**/.output/**', '**/.toolchain/**', '**/.pnpm-store/**', '**/generated/**', '**/test-results/**', '**/playwright-report/**', 'Microsoft/**'] },
  { ...eslint.configs.recommended, files: ['**/*.ts', '**/*.mjs'] },
  ...tseslint.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
    rules: { 'vue/multi-word-component-names': 'off', 'no-undef': 'off' },
  },
  { files: ['**/*.ts', '**/*.mts'], rules: { 'no-undef': 'off' } },
)
