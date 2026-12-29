<script setup lang="ts">
import { CheckIcon, CircleDashedIcon } from '@lucide/vue'

/** What the Researcher has so far, where it is from, and what is still missing. */
const found = [['Opens with a short demo', 'quarry.example/blog/launch'], ['Leads with one number', 'tern.example/hello'], ['Names the problem first', 'pinpoint.example/launch']] as const
</script>

<template>
  <ol class="divide-y divide-border/60 rounded-md border bg-card" aria-label="Examples found so far" data-name="Examples found so far">
    <li v-for="[name, from] in found" :key="name" class="flex min-h-8 flex-wrap items-center gap-x-2.5 px-3 text-[13px]"><CheckIcon class="size-3 shrink-0 text-ok" /><span class="shrink-0">{{ name }}</span><span class="data ml-auto truncate text-muted-foreground">{{ from }}</span></li>
    <li class="flex min-h-8 items-center gap-2.5 px-3 text-[13px] text-muted-foreground"><CircleDashedIcon class="size-3 shrink-0" />2 more, not found yet</li>
  </ol>
</template>
