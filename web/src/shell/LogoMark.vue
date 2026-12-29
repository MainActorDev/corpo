<script setup lang="ts">
defineProps<{ small?: boolean }>()
</script>

<template>
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <template v-if="small"><path d="M24 5 41 14v20l-17 9L7 34V14z" stroke-width="6" /><circle cx="24" cy="24" r="6" fill="currentColor" stroke="none" /></template>
    <template v-else><path d="M24 4 42 14v20L24 44 6 34V14z" stroke-width="3" /><path d="M24 13 34 18.500v11L24 35l-10-5.500v-11z" stroke-width="2" /><circle cx="24" cy="24" r="3.500" fill="currentColor" stroke="none" /></template>
  </svg>
</template>
