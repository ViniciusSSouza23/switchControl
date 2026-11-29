<script setup lang="ts">
import { flagCategories, flagTypes } from '@feature-control/shared-types'
import type { FeatureFlag, FlagCategory, FlagType } from '@feature-control/shared-types'
import { categoryLabels, decodeFlag, displayValue, TypeDefaults } from '~/services/flags'
const props = defineProps<{ flag?: FeatureFlag }>()
const emit = defineEmits<{ submit: [Record<string, unknown>]; cancel: [] }>()
const old = props.flag
const expiration = old?.expiresAt ? new Date(old.expiresAt) : null
const date = expiration ? [expiration.getFullYear(), String(expiration.getMonth() + 1).padStart(2, '0'), String(expiration.getDate()).padStart(2, '0')].join('-') : ''
const fields = reactive({
  key: old?.key ?? '', name: old?.name ?? '', description: old?.description ?? '',
  type: old?.type ?? 'boolean' as FlagType, category: old?.category ?? 'release' as FlagCategory,
  defaultValue: old ? displayValue(old.defaultValue, old.type) : 'false', owner: old?.owner ?? '',
  tags: old?.tags.join(', ') ?? '', expiresAt: date,
})
const error = ref('')
watch(() => fields.type, (value) => { fields.defaultValue = TypeDefaults[value] })

function save() {
  const { key, type, name, description, category, owner } = fields
  error.value = ''
  try {
    const decoded = decodeFlag(fields)
    const data: Record<string, unknown> = { name, description, category, owner, ...decoded }
    if (!old) Object.assign(data, { key, type })
    else {
      if (JSON.stringify(decoded.defaultValue) === JSON.stringify(old.defaultValue)) delete data.defaultValue
      if (date === fields.expiresAt) delete data.expiresAt
    }
    emit('submit', data)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Valor inválido' }
}
</script>
<template>
  <form class="panel fields" @submit.prevent="save">
    <div class="split"><label>Nome<input v-model="fields.name" minlength="2" maxlength="100" required></label><label>Chave<input v-model="fields.key" :disabled="!!flag" pattern="[a-z][a-z0-9]*(?:-[a-z0-9]+)*" maxlength="64" required></label></div>
    <label>Descrição<textarea v-model="fields.description" maxlength="1000" /></label>
    <div class="split"><label>Tipo<select v-model="fields.type" :disabled="!!flag"><option v-for="item in flagTypes" :key="item">{{ item }}</option></select></label><label>Categoria<select v-model="fields.category"><option v-for="item in flagCategories" :key="item" :value="item">{{ categoryLabels[item] }}</option></select></label></div>
    <p v-if="fields.category === 'permission'" class="notice">Use esta categoria para apresentação. A autorização permanece no backend.</p>
    <label>Valor padrão<textarea v-model="fields.defaultValue" :rows="fields.type === 'json' ? 4 : 1" /></label>
    <div class="split"><label>Responsável<input v-model="fields.owner" maxlength="100"></label><label>Prazo de remoção<input v-model="fields.expiresAt" type="date"></label></div>
    <label>Tags separadas por vírgula<input v-model="fields.tags"></label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="actions"><ElButton type="primary" native-type="submit">Continuar</ElButton><ElButton @click="emit('cancel')">Cancelar</ElButton></div>
  </form>
</template>
