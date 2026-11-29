<script setup lang="ts">
defineProps<{ project: string }>()
</script>
<template><nav class="tabs" aria-label="Navegação do projeto">
  <NuxtLink :to="'/projects/' + project">Visão geral</NuxtLink>
  <NuxtLink :to="'/projects/' + project + '/flags'">Feature flags</NuxtLink>
  <NuxtLink :to="'/projects/' + project + '/environments'">Ambientes</NuxtLink>
  <NuxtLink :to="'/projects/' + project + '/compare'">Comparação</NuxtLink>
</nav></template>
