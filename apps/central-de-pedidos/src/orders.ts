export const states = {
  received: 'Recebido',
  preparing: 'Em preparo',
  completed: 'Concluído',
} as const

export type OrderState = keyof typeof states
export interface Order {
  id: number
  customer: string
  product: string
  units: number
  priority: boolean
  state: OrderState
}

const storageKey = 'feature-control:central-de-pedidos:orders'
const initialOrders: Order[] = [
  { id: 1043, customer: 'Loja Centro', product: 'Kit de reposição', units: 4, priority: false, state: 'received' },
  { id: 1042, customer: 'Mercado do Bairro', product: 'Etiquetas de estoque', units: 8, priority: false, state: 'preparing' },
  { id: 1041, customer: 'Armazém Norte', product: 'Embalagens pequenas', units: 6, priority: false, state: 'completed' },
]

function isOrder(value: unknown): value is Order {
  if (!value || typeof value !== 'object') return false
  const order = value as Partial<Order>
  return Number.isSafeInteger(order.id) && typeof order.customer === 'string' &&
    typeof order.product === 'string' && Number.isSafeInteger(order.units) &&
    typeof order.priority === 'boolean' && typeof order.state === 'string' &&
    Object.hasOwn(states, order.state)
}

export function loadOrders(): Order[] {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved !== null) {
      const value: unknown = JSON.parse(saved)
      if (Array.isArray(value) && value.every(isOrder)) return value
    }
  } catch {
    // The app can still run if browser storage is unavailable.
  }
  return initialOrders
}

export function saveOrders(orders: Order[]): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify(orders))
    return true
  } catch {
    return false
  }
}
