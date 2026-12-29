<script setup lang="ts">
/** The line above a list or a table: its name, how many, and what can be done with it. */
withDefaults(defineProps<{ title: string, count?: number | string, note?: string, as?: string }>(), { as: 'h2' })
</script>

<template>
  <div class="flex min-h-10 items-center gap-2 px-4 max-md:min-h-11">
    <component :is="as" class="shrink-0 font-medium text-[13px]">{{ title }}</component><span v-if="count !== undefined" class="data text-muted-foreground">{{ count }}</span>
    <span v-if="note" class="truncate text-muted-foreground text-xs">{{ note }}</span>
    <div class="ml-auto flex items-center gap-2"><slot /></div>
  </div>
</template>
