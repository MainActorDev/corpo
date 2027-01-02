<script setup lang="ts">
import { GlobeIcon } from '@lucide/vue'

/** Text that was made from the web, or from what a tool of a plugin answered. `long` says in one line what that means. */
defineProps<{ long?: boolean }>()
const why = 'An agent wrote this after reading text from outside, such as a web page or the answer of a plugin. Check what matters.'
</script>

<template>
  <span class="inline-flex shrink-0 items-center gap-1 text-muted-foreground text-xs" :title="long ? undefined : why" data-web><GlobeIcon class="size-3 shrink-0" aria-hidden="true" />From outside<span :class="!long && 'sr-only'">. {{ why }}</span></span>
</template>
