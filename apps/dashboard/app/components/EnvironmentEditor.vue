<script setup lang="ts">
import { operators } from '@feature-control/shared-types'
import type { Configuration, Environment, FeatureFlag, Operator } from '@feature-control/shared-types'
import { api } from '~/services/api'
import { configuration, displayValue, parseValue } from '~/services/flags'
const props = defineProps<{ flag: FeatureFlag; environment: Environment; section: string; writable: boolean; toggleOnly: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const change = useChange()
const message = ref('')
const current = computed(() => configuration(props.flag, props.environment.code))
const form = reactive({ enabled: false, value: '', offValue: '', match: 'and' as Configuration['match'], rollout: 100 })
const rules = ref<{ attribute: string; operator: Operator; value: string }[]>([])
watch([current, () => props.environment.code, () => props.section], ([config]) => {
  const { enabled, value, offValue, match, rollout } = config
  Object.assign(form, { enabled, value: displayValue(value, props.flag.type), offValue: displayValue(offValue, props.flag.type), match, rollout })
  rules.value = config.rules.map((rule) => ({ ...rule, value: JSON.stringify(rule.value) }))
  message.value = ''
}, { immediate: true })

function save() {
  const { flag, environment, section, writable, toggleOnly } = props
  if (!writable && !toggleOnly) return
  try {
    let values: Partial<Configuration>
    if (toggleOnly) {
      values = { enabled: form.enabled }
    } else if (section === 'targeting') {
      values = { match: form.match, rules: rules.value.map((rule) => ({ ...rule, value: parseValue(rule.value, 'json') })) }
    } else if (section === 'rollout') {
      values = { rollout: form.rollout }
    } else {
      values = { enabled: form.enabled, value: parseValue(form.value, flag.type), offValue: parseValue(form.offValue, flag.type) }
    }
    const action = toggleOnly ? (form.enabled ? 'Ativar flag' : 'Desativar flag') : 'Salvar configuração'
    change.request(action + ' em ' + environment.code, environment.kind === 'production', async (body) => {
      await api('/flags/' + flag.id + '/environments/' + environment.code + (toggleOnly ? '/status' : ''), { method: 'PATCH', body: { ...values, ...body } })
      emit('saved')
    })
  } catch (cause) { message.value = cause instanceof Error ? cause.message : 'Valor inválido.' }
}
function kill() {
  const { flag, environment } = props
  const active = !current.value.killSwitch
  change.request((active ? 'Acionar' : 'Desligar') + ' Kill Switch em ' + environment.code, environment.kind === 'production', async (body) => {
    await api('/flags/' + flag.id + '/kill-switch', { method: 'POST', body: { ...body, environment: environment.code, active } })
    emit('saved')
  })
}
</script>
<template>
  <form class="panel fields" @submit.prevent="save">
    <div class="actions"><h2>Configuração de {{ environment.code }}</h2><span v-if="environment.kind === 'production'" class="pill warn">Produção</span><span v-if="current.killSwitch" class="pill warn">Kill Switch ativo</span></div>
    <fieldset :disabled="!writable && !toggleOnly" class="unboxed fields">
      <template v-if="section === 'targeting'">
        <label>Combinar condições<select v-model="form.match"><option value="and">AND · todas</option><option value="or">OR · qualquer</option></select></label>
        <p v-if="!rules.length" class="muted">Sem regras de segmentação para este ambiente.</p>
        <div v-for="(rule, index) in rules" :key="index" class="rule-row">
          <label>Atributo<input v-model="rule.attribute" required pattern="[a-zA-Z][a-zA-Z0-9_\-]{0,63}" placeholder="segment"></label>
          <label>Operador<select v-model="rule.operator"><option v-for="operator in operators" :key="operator">{{ operator }}</option></select></label>
          <label>Valor JSON<input v-model="rule.value" required placeholder='"postpaid"'></label>
          <ElButton v-if="writable" @click="rules.splice(index, 1)">Remover</ElButton>
        </div>
        <div v-if="writable"><ElButton :disabled="rules.length >= 30" @click="rules.push({ attribute: '', operator: 'equals', value: '' })">Adicionar regra</ElButton></div>
      </template>
      <template v-else-if="section === 'rollout'">
        <div>
          <p>Percentual de rollout · <strong>{{ form.rollout }}%</strong></p>
          <ElSlider v-model="form.rollout" :disabled="!writable" aria-label="Percentual de rollout" />
        </div>
        <p class="muted">O identificador anônimo mantém o usuário no mesmo grupo neste ambiente.</p>
      </template>
      <template v-else>
        <ElCheckbox v-model="form.enabled" :disabled="!writable && !toggleOnly">Habilitada neste ambiente</ElCheckbox>
        <div class="split"><label>Valor ativo<textarea v-model="form.value" :readonly="!writable" rows="3" /></label><label>Valor de desligamento<textarea v-model="form.offValue" :readonly="!writable" rows="3" /></label></div>
      </template>
    </fieldset>
    <p v-if="message" class="error" role="alert">{{ message }}</p>
    <div v-if="writable || toggleOnly" class="actions"><ElButton type="primary" native-type="submit" :disabled="toggleOnly && form.enabled === current.enabled">{{ toggleOnly ? 'Salvar ativação' : 'Salvar configuração' }}</ElButton><ElButton v-if="writable && section === 'environments'" type="danger" plain @click="kill">{{ current.killSwitch ? 'Desligar Kill Switch' : 'Acionar Kill Switch' }}</ElButton></div>
  </form>
  <ChangeDialog :change="change" />
</template>
