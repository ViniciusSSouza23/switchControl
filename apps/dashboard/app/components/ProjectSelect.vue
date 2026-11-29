<script setup lang="ts">
const store = usePlatform()
</script>

<template>
  <label class="inline">
    Projeto
    <ElSelect v-model="store.project" aria-label="Projeto" placeholder="Nenhum projeto disponível" :disabled="!store.projects.length">
      <ElOption v-for="item in store.projects" :key="item.id" :value="item.slug" :label="item.name" />
    </ElSelect>
  </label>
</template>
