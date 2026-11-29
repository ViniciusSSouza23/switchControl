<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useFeatureFlag, useFeatureFlags } from '@feature-control/vue'
import { configured, environment } from './flags'
import { loadOrders, saveOrders, states } from './orders'
import type { Order, OrderState } from './orders'

const { snapshot } = useFeatureFlags()
const priorityAvailable = useFeatureFlag<boolean>('pedidos-prioritarios', false)
const configuredLimit = useFeatureFlag<number>('limite-de-unidades', 10)
const unitLimit = computed(() => {
  const value = configuredLimit.value
  return Number.isSafeInteger(value) && value >= 1 ? value : 10
})
const sourceLabels = { api: 'API', cache: 'Cache', fallback: 'Padrão local' }
const stateKeys = Object.keys(states) as OrderState[]
const nextState: Partial<Record<OrderState, OrderState>> = { received: 'preparing', preparing: 'completed' }
const nextAction = { received: 'Iniciar preparo', preparing: 'Concluir pedido', completed: '' }

const orders = ref(loadOrders())
const filter = ref<OrderState | 'all'>('all')
const form = reactive({ customer: '', product: '', units: 1, priority: false })
const error = ref('')
const feedback = ref('')
const selectedOrders = computed(() => filter.value === 'all'
  ? orders.value
  : orders.value.filter(({ state }) => state === filter.value))
const counts = computed(() => {
  const result = { received: 0, preparing: 0, completed: 0 }
  for (const { state } of orders.value) result[state]++
  return result
})

watch(priorityAvailable, (available) => {
  if (!available) form.priority = false
})

function updateOrders(next: Order[], message: string) {
  orders.value = next
  feedback.value = saveOrders(next) ? message : message + ' O navegador guardará os dados apenas nesta página.'
}

function addOrder() {
  error.value = ''
  const customer = form.customer.trim()
  const product = form.product.trim()
  const units = Number(form.units)
  if (!customer || !product) {
    error.value = 'Preencha o cliente e o produto.'
    return
  }
  if (!Number.isSafeInteger(units) || units < 1 || units > unitLimit.value) {
    error.value = 'Informe uma quantidade entre 1 e ' + unitLimit.value + '.'
    return
  }
  const id = orders.value.reduce((highest, item) => Math.max(highest, item.id), 1040) + 1
  const order: Order = {
    id, customer, product, units, priority: priorityAvailable.value && form.priority, state: 'received',
  }
  updateOrders([order, ...orders.value], 'Pedido PED-' + id + ' registrado.')
  filter.value = 'all'
  Object.assign(form, { customer: '', product: '', units: 1, priority: false })
}

function advance(order: Order) {
  const state = nextState[order.state]
  if (!state) return
  updateOrders(orders.value.map((item) => item.id === order.id ? { ...item, state } : item),
    'Pedido PED-' + order.id + ' atualizado para ' + states[state].toLocaleLowerCase('pt-BR') + '.')
}
</script>

<template>
  <header class="topbar">
    <div class="shell topbar-content">
      <span class="brand">Central de Pedidos</span>
      <div class="connection" aria-live="polite">
        <span class="connection-dot" :class="snapshot.connection" aria-hidden="true"></span>
        <span>{{ environment }} · <span data-testid="flag-source">{{ sourceLabels[snapshot.source] }}</span></span>
        <span v-if="snapshot.revision !== null" class="revision">Revisão {{ snapshot.revision }}</span>
      </div>
    </div>
  </header>

  <main class="shell">
    <section class="overview" aria-labelledby="page-title">
      <div>
        <h1 id="page-title">Operação de pedidos</h1>
        <p>Registre pedidos e acompanhe o andamento de cada entrega.</p>
      </div>
      <dl class="counts">
        <div v-for="state in stateKeys" :key="state">
          <dt>{{ states[state] }}</dt>
          <dd>{{ counts[state] }}</dd>
        </div>
      </dl>
    </section>

    <p v-if="!configured" class="notice" role="status">
      O exemplo está usando os valores padrão. Execute o setup para conectar as flags da plataforma.
    </p>

    <div class="workspace">
      <section class="panel form-panel" aria-labelledby="form-title">
        <h2 id="form-title">Novo pedido</h2>
        <form class="order-form" @submit.prevent="addOrder">
          <label for="customer">Cliente</label>
          <input id="customer" v-model="form.customer" placeholder="Ex. Loja Centro" maxlength="80" required>
          <label for="product">Produto</label>
          <input id="product" v-model="form.product" placeholder="Ex. Kit de reposição" maxlength="80" required>
          <label for="units">Quantidade de unidades</label>
          <input id="units" v-model.number="form.units" type="number" min="1" :max="unitLimit"
            aria-describedby="units-limit" required>
          <small id="units-limit" data-testid="units-limit">Limite de {{ unitLimit }} unidades por pedido</small>
          <label v-if="priorityAvailable" class="priority-option">
            <input v-model="form.priority" type="checkbox">
            Marcar como prioritário
          </label>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <button type="submit" class="primary">Registrar pedido</button>
        </form>
      </section>

      <section class="panel queue-panel" aria-labelledby="queue-title">
        <div class="queue-heading">
          <h2 id="queue-title">Fila de pedidos</h2>
          <div class="filters" role="group" aria-label="Filtrar pedidos por status">
            <button type="button" :aria-pressed="filter === 'all'" @click="filter = 'all'">Todos</button>
            <button v-for="state in stateKeys" :key="state" type="button" :aria-pressed="filter === state"
              @click="filter = state">{{ states[state] }}</button>
          </div>
        </div>

        <p v-if="!selectedOrders.length" class="empty">Nenhum pedido neste status.</p>
        <ul v-else class="orders">
          <li v-for="order in selectedOrders" :key="order.id" class="order">
            <div class="order-details">
              <div class="order-id">
                <span>PED-{{ order.id }}</span>
                <span v-if="order.priority" class="priority-tag">Prioritário</span>
              </div>
              <strong>{{ order.customer }}</strong>
              <small>{{ order.product }} · {{ order.units }} un.</small>
            </div>
            <div class="order-actions">
              <span class="order-state" :class="order.state">{{ states[order.state] }}</span>
              <button v-if="nextState[order.state]" type="button" class="secondary"
                :aria-label="nextAction[order.state] + ' PED-' + order.id" @click="advance(order)">
                {{ nextAction[order.state] }}
              </button>
            </div>
          </li>
        </ul>
        <p class="feedback" role="status">{{ feedback }}</p>
      </section>
    </div>
  </main>
</template>
