<script setup lang="ts">
import { hasPermission, roles } from '@feature-control/shared-types'
import type { Page, Role, UserAccount } from '@feature-control/shared-types'
import { homePath, roleLabels } from '~/services/access'
import { api, errorMessage } from '~/services/api'

const store = usePlatform()
const change = useChange()
const page = ref(1)
const showCreate = ref(false)
const registering = ref(false)
const registerError = ref('')
const createForm = reactive({ name: '', username: '', password: '', role: 'VIEWER' as Role, reason: '' })
const { data, status, error, refresh } = useAsyncData('users', () =>
  api<Page<UserAccount>>('/users', { query: { page: page.value } }), { watch: [page] })
const drafts = ref<Record<string, Role>>({})
watch(data, (result) => {
  drafts.value = Object.fromEntries((result?.items ?? []).map(({ id, role }) => [id, role]))
}, { immediate: true })

const roleDescriptions: Record<Role, string> = {
  ADMIN: 'Gerencia todos os recursos, usuários, permissões, configurações e integrações.',
  TECH_LEAD: 'Gerencia projetos, ambientes e flags em qualquer ambiente e consulta a auditoria.',
  DEVELOPER: 'Gerencia projetos, ambientes e flags em qualquer ambiente.',
  QA: 'Consulta projetos, ambientes e flags e altera exclusivamente a ativação das flags.',
  VIEWER: 'Consulta projetos, flags e ambientes.',
}

function closeRegistration() {
  showCreate.value = false
  registerError.value = ''
  Object.assign(createForm, { name: '', username: '', password: '', role: 'VIEWER', reason: '' })
}

async function registerUser() {
  if (registering.value) return
  registering.value = true
  registerError.value = ''
  try {
    const account = await api<UserAccount>('/users', { method: 'POST', body: { ...createForm } })
    closeRegistration()
    store.notify('Usuário ' + account.username + ' cadastrado.')
  } catch (cause) {
    registerError.value = errorMessage(cause)
    return
  } finally {
    registering.value = false
  }
  await refresh()
}

function saveRole(account: UserAccount) {
  const role = drafts.value[account.id]
  if (!role || role === account.role) return
  change.request('Alterar perfil de ' + account.username + ' para ' + roleLabels[role], false, async ({ reason }) => {
    const updated = await api<UserAccount>('/users/' + account.id + '/role', { method: 'PATCH', body: { role, reason } })
    if (data.value) {
      data.value = { ...data.value, items: data.value.items.map((item) => item.id === updated.id ? updated : item) }
    }
    if (store.user?.username === updated.username) {
      await store.session()
      await navigateTo(store.user ? homePath(store.user) : '/login')
    }
  })
}
</script>

<template>
  <header class="page-heading">
    <div><h1>Usuários</h1><p>Cadastre contas e gerencie seus perfis de acesso.</p></div>
    <ElButton v-if="!showCreate && store.hasPermission('users:manage')" type="primary" @click="showCreate = true">
      <Icon name="lucide:plus" /> Novo usuário
    </ElButton>
  </header>

  <form v-if="showCreate" class="panel fields" style="margin-bottom: 16px" aria-labelledby="register-user" @submit.prevent="registerUser">
    <h2 id="register-user">Cadastrar usuário</h2>
    <fieldset class="fields unboxed" :disabled="registering">
      <div class="split">
        <label>Nome<input v-model.trim="createForm.name" required minlength="2" maxlength="100" autocomplete="off"></label>
        <label>Login<input v-model.trim="createForm.username" required maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      </div>
      <div class="split">
        <label>Senha inicial<input v-model="createForm.password" type="password" required minlength="8" maxlength="256" autocomplete="new-password">
          <small class="muted">Mínimo de 8 caracteres.</small>
        </label>
        <label>Perfil de acesso<ElSelect v-model="createForm.role" aria-label="Perfil de acesso">
          <ElOption v-for="role in roles" :key="role" :value="role" :label="roleLabels[role]" />
        </ElSelect></label>
      </div>
      <label>Motivo do cadastro<textarea v-model.trim="createForm.reason" required minlength="3" maxlength="300" rows="2" /></label>
      <div class="actions">
        <ElButton native-type="submit" type="primary">{{ registering ? 'Cadastrando…' : 'Cadastrar' }}</ElButton>
        <ElButton @click="closeRegistration">Cancelar</ElButton>
      </div>
    </fieldset>
    <p v-if="registerError" class="error" role="alert">{{ registerError }}</p>
  </form>

  <LoadState :pending="status === 'pending'" :error="error" :empty="!data?.items.length" @retry="refresh()">
    <div class="panel table-wrap">
      <table>
        <thead><tr><th scope="col">Usuário</th><th scope="col">Perfil atual</th><th scope="col">Escopo de ambientes</th><th scope="col">Alterar perfil</th></tr></thead>
        <tbody>
          <tr v-for="account in data?.items" :key="account.id">
            <td><strong>{{ account.name }}</strong><small>{{ account.username }}</small></td>
            <td>{{ roleLabels[account.role] }}</td>
            <td>{{ hasPermission(account, 'settings:manage') || !account.environmentCodes ? 'Conforme o perfil' : account.environmentCodes.join(', ') || 'Nenhum ambiente' }}</td>
            <td>
              <form class="actions" @submit.prevent="saveRole(account)">
                <ElSelect v-model="drafts[account.id]" :aria-label="'Perfil de ' + account.username">
                  <ElOption v-for="role in roles" :key="role" :value="role" :label="roleLabels[role]" />
                </ElSelect>
                <ElButton native-type="submit" :disabled="drafts[account.id] === account.role">Salvar</ElButton>
              </form>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination v-if="data" v-model="page" :total="data.total" :limit="data.limit" />
  </LoadState>

  <details class="panel stack" style="margin-top: 16px">
    <summary>Permissões por perfil</summary>
    <dl>
      <template v-for="role in roles" :key="role">
        <dt><strong>{{ roleLabels[role] }}</strong></dt>
        <dd>{{ roleDescriptions[role] }}</dd>
      </template>
    </dl>
  </details>
  <ChangeDialog :change="change" />
</template>
