<script setup lang="ts">
import type { PausedSchedule } from '../../../server/src/api-types.ts'
import { PauseCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { when } from '../state/format'
import { scheduleAt } from '../state/schedules'

/** A schedule that paused itself, among the questions under Needs you. It asks nothing, so it only leads to its page. */
defineProps<{ paused: PausedSchedule }>()
</script>

<template>
  <article class="flex flex-wrap items-center gap-3 p-4" data-paused-card>
    <PauseCircleIcon class="size-8 shrink-0 text-ask" :stroke-width="1.5" />
    <div class="min-w-56 flex-1 [overflow-wrap:anywhere]"><h3 class="font-semibold text-base leading-5">{{ paused.title }} is paused</h3><p class="mt-0.5 text-[13px] text-muted-foreground">Three days in a row did not end well. Nothing starts until you switch it on again.</p><p class="flex flex-wrap gap-x-3 text-muted-foreground text-xs leading-5"><span>{{ paused.projectName }}</span><span class="data">{{ when(paused.since) }}</span></p></div>
    <Button as-child class="max-sm:w-full"><RouterLink :to="scheduleAt(paused.projectId, paused.id)">See what went wrong</RouterLink></Button>
  </article>
</template>
