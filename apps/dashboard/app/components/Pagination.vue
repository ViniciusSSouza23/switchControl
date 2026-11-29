<script setup lang="ts">
const props = defineProps<{ total: number; limit: number }>()
const page = defineModel<number>({ required: true })
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.limit)))
watch(pages, (value) => { if (page.value > value) page.value = value })
</script>
<template>
  <div class="pagination">
    <span>{{ total }} registros · Página {{ page }} de {{ pages }}</span>
    <ElPagination
      v-model:current-page="page"
      :total="total"
      :page-size="limit"
      :pager-count="5"
      layout="prev, pager, next"
      size="small"
      background
    />
  </div>
</template>
