<script setup lang="ts">
import { errorMessage } from '~/services/api'
defineProps<{ pending: boolean; error?: unknown; empty?: boolean; message?: string }>()
defineEmits<{ retry: [] }>()
</script>
<template>
  <div v-if="pending" class="panel" role="status" aria-label="Carregando">
    <ElSkeleton :rows="3" animated />
  </div>
  <div v-else-if="error" class="panel stack">
    <ElAlert :title="errorMessage(error)" type="error" :closable="false" show-icon />
    <div><ElButton @click="$emit('retry')">Tentar novamente</ElButton></div>
  </div>
  <ElEmpty v-else-if="empty" class="panel" :description="message || 'Nenhum resultado encontrado.'" :image-size="72" />
  <slot v-else />
</template>
