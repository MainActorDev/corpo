<script setup lang="ts">
import { cn } from '@repo/shadcn-vue/lib/utils'

/** One drawing recipe for every plugin: one line weight on the same square as a role mark. */
const props = defineProps<{ id: string, class?: string }>()
</script>

<template>
  <svg viewBox="0 0 48 48" :class="cn('size-5 shrink-0 text-foreground', props.class)" data-art="plugin" :data-plugin="id" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect x="1" y="1" width="46" height="46" rx="7" fill="hsl(var(--mark))" stroke="hsl(var(--mark-edge))" stroke-width="2" />
    <g v-if="id === 'news-feeds'" stroke="currentColor" stroke-width="2.800"><path d="M14 23a11 11 0 0 1 11 11M14 14a20 20 0 0 1 20 20" /><circle cx="15.500" cy="32.500" r="1.500" fill="currentColor" /></g>
    <g v-else-if="id === 'morning-brief'" stroke="currentColor" stroke-width="2.800"><rect x="12" y="11" width="24" height="26" rx="2.500" /><path d="M17 18h14" stroke-width="4" /><path d="M17 25h5M17 31h5M27 25h4M27 31h4" /></g>
    <!-- A piece that fits to another one, for every plugin that Corpo has no drawing of. -->
    <g v-else-if="id !== 'web-search'" stroke="currentColor" stroke-width="2.800"><path d="M13 19.500a2 2 0 0 1 2-2h5a4 4 0 1 1 8 0h3a2 2 0 0 1 2 2v4a4 4 0 1 1 0 8v3a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2z" /></g>
    <g v-else stroke="currentColor" stroke-width="2.800"><path d="m28.500 28.500 7 7" stroke-width="4.500" /><circle cx="21.500" cy="21.500" r="9" fill="hsl(var(--mark))" /><path d="M17.500 21.500a4 4 0 0 1 4-4" /></g>
  </svg>
</template>
