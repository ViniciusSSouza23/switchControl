<script setup lang="ts">
defineProps<{ project: string }>()
</script>
<template>
  <nav class="tabs project-tabs" aria-label="Navegação do projeto">
    <NuxtLink :to="'/projects/' + project"><Icon name="lucide:layout-grid" /> Visão geral</NuxtLink>
    <NuxtLink :to="'/projects/' + project + '/flags'"><Icon name="lucide:flag" /> Feature flags</NuxtLink>
    <NuxtLink :to="'/projects/' + project + '/environments'"
      ><Icon name="lucide:layers" /> Ambientes</NuxtLink
    >
    <NuxtLink :to="'/projects/' + project + '/compare'"
      ><Icon name="lucide:git-compare-arrows" /> Comparação</NuxtLink
    >
  </nav>
</template>
