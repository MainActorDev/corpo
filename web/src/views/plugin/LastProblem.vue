<script setup lang="ts">
import type { PluginProblemNote } from '../../../../server/src/api-types.ts'
import { past } from '../../state/format'
import PluginLog from '../../parts/PluginLog.vue'

/** What went wrong with the tools of a plugin the last time. It can be over by now, so it is no alarm. */
defineProps<{ problem: PluginProblemNote }>()
</script>

<template>
  <section class="border-b px-4 py-3 text-[13px] leading-5" data-last-problem>
    <h3 class="font-semibold text-sm">The last problem with its tools</h3>
    <p class="max-w-3xl [overflow-wrap:anywhere]"><span class="data mr-2 text-muted-foreground">{{ past(problem.at) }}</span>{{ problem.text }}</p>
    <PluginLog :key="problem.at" :log="problem.log" class="max-w-3xl" />
  </section>
</template>
