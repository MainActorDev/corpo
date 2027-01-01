<script setup lang="ts">
/** Questions that somebody else answered first. */
defineProps<{ texts: string[] }>()
</script>

<template>
  <div role="status" class="text-[13px] text-muted-foreground [overflow-wrap:anywhere]" data-late><p v-for="(t, i) in texts" :key="i"><span class="text-foreground">This was already answered:</span> {{ t }}</p></div>
</template>
