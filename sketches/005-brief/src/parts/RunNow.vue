<script setup lang="ts">
import type { RunScheduleAnswer, ScheduleInfo } from '../../../../server/src/api-types.ts'
import { PlayIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Failed from '@web/parts/Failed.vue'
import { announce } from '@web/state/announce'
import { changed } from '@web/state/live'
import { useSending } from '@web/state/sending'
import { computed } from 'vue'
import { runOpen, scheduleTouches } from '../state'

const props = defineProps<{ project: string, schedule: ScheduleInfo, size?: 'sm' | 'default', variant?: 'default' | 'outline' }>()
const emit = defineEmits<{ started: [] }>()
const { busy, problem, send } = useSending(() => `run-schedule:${props.schedule.id}`)
/** Why it cannot start now. */
const not = computed(() => !props.schedule.agent ? 'Its agent was removed' : runOpen(props.schedule) ? 'The last run is still open' : '')
async function run() {
  const done = await send<RunScheduleAnswer>(`/api/schedules/${props.schedule.id}/run`)
  if (!done)
    return
  changed(scheduleTouches(props.project), done.asOf)
  announce(`${props.schedule.title} has started`)
  emit('started')
}
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-2"><Button :size="size ?? 'sm'" :variant="variant ?? 'outline'" :disabled="busy || !!not" :title="not || undefined" data-run-now @click="run"><PlayIcon class="size-3.5" />Run now</Button><Failed :problem="problem" :busy="busy" what="Not started." @again="run" /></span>
</template>
