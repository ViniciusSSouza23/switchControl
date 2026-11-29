<script setup lang="ts">
import { api, errorMessage } from '~/services/api'

const store = usePlatform()
const form = reactive({ currentPassword: '', newPassword: '', confirmation: '' })
const saving = ref(false)
const error = ref('')

async function savePassword() {
  if (saving.value) return
  const { currentPassword, newPassword, confirmation } = form
  if (newPassword !== confirmation) {
    error.value = 'As novas senhas precisam ser iguais.'
    return
  }

  saving.value = true
  error.value = ''
  try {
    await api('/auth/password', { method: 'PATCH', body: { currentPassword, newPassword } })
    Object.assign(form, { currentPassword: '', newPassword: '', confirmation: '' })
    store.notify('Senha alterada.')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="fields" aria-labelledby="change-password-heading" @submit.prevent="savePassword">
    <h3 id="change-password-heading">Alterar senha</h3>
    <fieldset class="fields unboxed" :disabled="saving">
      <label>Senha atual<input v-model="form.currentPassword" type="password" required maxlength="256" autocomplete="current-password"></label>
      <div class="split">
        <label>Nova senha<input v-model="form.newPassword" type="password" required minlength="8" maxlength="256" autocomplete="new-password" aria-describedby="new-password-hint"></label>
        <label>Confirmar nova senha<input v-model="form.confirmation" type="password" required minlength="8" maxlength="256" autocomplete="new-password"></label>
      </div>
      <small id="new-password-hint" class="muted">Mínimo de 8 caracteres.</small>
      <div><ElButton native-type="submit" type="primary">{{ saving ? 'Salvando…' : 'Salvar senha' }}</ElButton></div>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </form>
</template>
