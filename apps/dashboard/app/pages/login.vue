<script setup lang="ts">
import type { CurrentUser } from '@feature-control/shared-types'
import { homePath } from '~/services/access'
import { api, errorMessage } from '~/services/api'
definePageMeta({ layout: false })
const store = usePlatform()
const username = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
async function login() {
  error.value = ''
  busy.value = true
  try {
    store.user = await api<CurrentUser>('/auth/login', {
      method: 'POST',
      body: { username: username.value, password: password.value },
    })
    await navigateTo(homePath(store.user))
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="login">
    <section class="login-card" aria-labelledby="login-title">
      <header class="login-brand"><WorkspaceBrand /></header>
      <form class="fields login-form" @submit.prevent="login">
        <h1 id="login-title">Entrar na plataforma</h1>
        <label for="login-username">Usuário<ElInput id="login-username" v-model="username" required autocomplete="username" /></label>
        <label for="login-password">Senha<ElInput id="login-password" v-model="password" required type="password" autocomplete="current-password" /></label>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <ElButton class="login-submit" type="primary" native-type="submit" :loading="busy">Entrar</ElButton>
        <p class="login-demo">Demonstração local <code>admin</code> / <code>demo-flags</code></p>
      </form>
    </section>
  </main>
</template>
