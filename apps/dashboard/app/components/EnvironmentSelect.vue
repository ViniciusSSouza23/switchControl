<script setup lang="ts">
import type { Environment } from '@feature-control/shared-types'

const props = defineProps<{ environments: Environment[] }>()
const code = defineModel<string>({ required: true })
const production = computed(() =>
  props.environments.some((item) => item.code === code.value && item.kind === 'production'),
)
</script>

<template>
  <label class="inline">
    Ambiente
    <ElSelect v-model="code" aria-label="Ambiente" :class="{ 'production-select': production }">
      <ElOption v-for="item in environments" :key="item.code" :value="item.code" :label="item.code" />
    </ElSelect>
  </label>
</template>
