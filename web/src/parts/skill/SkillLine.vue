<script setup lang="ts">
import { InfoIcon } from '@lucide/vue'
import { span } from '../../state/format'

/** A line between the steps that the page itself adds. It looks like a step without anything to open. `at` is the time worked by then. */
defineProps<{ text: string, at: number }>()
</script>

<template>
  <div class="flex items-start gap-2.5 px-4 py-1.5 max-md:gap-2 max-md:px-3" data-skill-line>
    <span class="data w-9 shrink-0 text-right text-muted-foreground">{{ span(at) }}</span><InfoIcon class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><p class="flex-1 text-[13px] text-muted-foreground leading-5 [overflow-wrap:anywhere]">{{ text }}</p>
  </div>
</template>
