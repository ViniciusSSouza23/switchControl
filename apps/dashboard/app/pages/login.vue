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
    <aside class="login-story" aria-label="Sobre o Switch Control">
      <WorkspaceBrand />
      <div class="login-story-body">
        <h2>Controle cada entrega,<br /><span>flag por flag.</span></h2>
        <p>Organize projetos, valide funcionalidades e acompanhe mudanças em cada ambiente.</p>
        <ul class="login-benefits">
          <li><Icon name="lucide:toggle-right" /> Ative funcionalidades no momento certo</li>
          <li><Icon name="lucide:layers" /> Separe desenvolvimento, homologação e produção</li>
          <li><Icon name="lucide:history" /> Acompanhe cada decisão com a auditoria</li>
        </ul>
      </div>
      <p class="login-story-foot">Switch Control <span aria-hidden="true">·</span> Engineering TIM</p>
    </aside>
    <div class="login-main">
      <section class="login-card" aria-labelledby="login-title">
        <div class="login-brand"><WorkspaceBrand /></div>
        <form class="fields login-form" @submit.prevent="login">
          <header>
            <span class="eyebrow">Acesse seu workspace</span>
            <h1 id="login-title">Bem-vindo de volta</h1>
            <p>Entre com sua conta para gerenciar suas feature flags.</p>
          </header>
          <label for="login-username"
            >Usuário<ElInput id="login-username" v-model="username" required autocomplete="username"
          /></label>
          <label for="login-password"
            >Senha<ElInput
              id="login-password"
              v-model="password"
              required
              type="password"
              show-password
              autocomplete="current-password"
          /></label>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <ElButton class="login-submit" type="primary" native-type="submit" :loading="busy">Entrar</ElButton>
        </form>
        <div class="login-demo">
          <Icon name="lucide:flask-conical" />
          <div>
            <strong>Conta de demonstração</strong>Usuário <code>admin</code>
            <span aria-hidden="true">·</span> Senha <code>demo-flags</code>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>
