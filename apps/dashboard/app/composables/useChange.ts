import { errorMessage } from '~/services/api'

type Change = { reason: string; confirmProduction?: boolean }

export function useChange() {
  const store = usePlatform()
  const visible = ref(false)
  const title = ref('')
  const production = ref(false)
  const busy = ref(false)
  const error = ref('')
  let action: (change: Change) => Promise<unknown> = async () => undefined

  function request(label: string, requiresProduction: boolean, execute: typeof action) {
    title.value = label
    production.value = requiresProduction
    action = execute
    error.value = ''
    visible.value = true
  }
  async function submit(change: Change) {
    busy.value = true
    error.value = ''
    try {
      await action(change)
      visible.value = false
      store.notify('Alteração registrada.')
    } catch (cause) { error.value = errorMessage(cause) }
    finally { busy.value = false }
  }
  function close() { if (!busy.value) visible.value = false }
  return reactive({ visible, title, production, busy, error, request, submit, close })
}
