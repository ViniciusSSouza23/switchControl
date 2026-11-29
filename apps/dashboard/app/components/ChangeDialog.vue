<script setup lang="ts">
const props = defineProps<{ change: ReturnType<typeof useChange> }>()
const reasonId = useId()
const reason = ref('')
const confirm = ref(false)
watch(() => props.change.visible, (value) => {
  if (value) { reason.value = ''; confirm.value = false }
})
</script>
<template>
  <ElDialog
    :model-value="change.visible"
    :title="change.title"
    width="min(480px, 94vw)"
    :show-close="!change.busy"
    :close-on-click-modal="false"
    :close-on-press-escape="!change.busy"
    @update:model-value="change.close"
  >
    <form class="fields" @submit.prevent="change.submit({ reason: reason.trim(), confirmProduction: confirm })">
      <label :for="reasonId">Motivo da alteração<ElInput :id="reasonId" v-model="reason" type="textarea" required minlength="3" maxlength="300" :rows="3" /></label>
      <div v-if="change.production" class="notice prod">
        <ElCheckbox v-model="confirm">Confirmo a operação envolvendo produção</ElCheckbox>
      </div>
      <p v-if="change.error" class="error" role="alert">{{ change.error }}</p>
      <div class="actions end">
        <ElButton :disabled="change.busy" @click="change.close">Cancelar</ElButton>
        <ElButton type="primary" native-type="submit" :loading="change.busy" :disabled="reason.trim().length < 3 || (change.production && !confirm)">Confirmar</ElButton>
      </div>
    </form>
  </ElDialog>
</template>
