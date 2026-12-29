<script setup lang="ts">
/** One setting in three aligned columns: what it is, what it is set to, the control. */
defineProps<{ name: string, note?: string, value?: string }>()
</script>

<template>
  <div class="grid min-h-10 grid-cols-[13rem_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-1.5 transition-colors hover:bg-foreground/[0.025] max-md:grid-cols-[minmax(0,1fr)_auto] max-md:min-h-13" :data-name="name">
    <p class="text-[13px]">{{ name }}</p>
    <div class="flex flex-wrap items-baseline gap-x-3 text-[13px] max-md:order-last max-md:col-span-2"><span v-if="value" class="data">{{ value }}</span><span v-if="note" class="text-muted-foreground">{{ note }}</span><slot name="value" /></div>
    <div class="flex items-center justify-end gap-2"><slot /></div>
  </div>
</template>
