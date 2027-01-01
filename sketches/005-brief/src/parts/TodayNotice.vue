<script setup lang="ts">
import type { ProjectAnswer } from '../../../../server/src/api-types.ts'
import type { Slot } from '../state'
import { ArrowRightIcon, CalendarClockIcon, CircleAlertIcon, MessageCircleQuestionIcon, PauseCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { LoaderIcon } from '@web/elements/loader'
import StepNow from '@web/parts/run/StepNow.vue'
import { now } from '@web/state/clock'
import { span, timeOf, when } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed, nextTick, ref } from 'vue'
import { briefAt, scheduleAt } from '../place'
import { costOf, hoursWord, timeUsed } from '../state'
import RunNow from './RunNow.vue'

/** The place of today while there is no brief: what happens, and the one thing that can be done about it. */
const props = defineProps<{ slot_: Slot, named?: boolean }>()
const s = computed(() => props.slot_.schedule)
const run = computed(() => props.slot_.run)
const task = computed(() => run.value?.task ?? null)
const about = useAnswer<ProjectAnswer>(() => props.slot_.kind === 'live' ? `/api/projects/${props.slot_.project.id}` : null)
const step = computed(() => about.data?.threads.find(t => t.id === task.value?.threadId)?.currentStep)
const who = computed(() => s.value?.agent?.name ?? 'The agent')
const title = computed(() => ({
  live: `${who.value} writes the brief of today`, asks: 'The last brief waits for your answer', paused: 'The schedule is paused', failed: 'No brief today', next: 'No brief yet today', off: 'The schedule is off', none: 'No schedule makes this brief now', brief: '',
})[props.slot_.kind])
const says = computed(() => {
  const r = run.value
  switch (props.slot_.kind) {
    case 'live': return `Started at ${timeOf(r!.startedAt!)}. It comes here when it is ready.`
    case 'asks': return `${who.value} asked you something, and the brief of today was left out.`
    case 'paused': return 'Three days in a row did not end well, so Corpo switched it off. It stands under Needs you.'
    case 'failed': return r?.task ? `The run of ${timeOf(r.startedAt!)} was stopped after ${span(timeUsed(r.task))}, and cost ${costOf(r.task.used)}.` : r?.reason ?? 'The run ended without a brief.'
    case 'next': return `The next one starts ${when(s.value!.nextAt!)}, in ${hoursWord(Math.max(60_000, s.value!.nextAt! - now.value))}.`
    case 'off': return 'Switch it on, and the next brief comes at its time.'
    default: return 'The briefs from before are still here.'
  }
})
const last = computed(() => props.slot_.briefs[0])
const icons = { live: null, asks: MessageCircleQuestionIcon, paused: PauseCircleIcon, failed: CircleAlertIcon, next: CalendarClockIcon, off: CalendarClockIcon, none: CalendarClockIcon, brief: null }
const heading = ref<HTMLElement | null>(null)
const focusHeading = () => void nextTick(() => heading.value?.focus())
</script>

<template>
  <section class="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-5" :data-today="slot_.kind">
    <div class="flex min-w-56 flex-1 items-start gap-3">
      <span v-if="slot_.kind === 'live'" class="mt-1.5 inline-flex shrink-0 animate-spin" aria-hidden="true"><LoaderIcon :size="18" /></span><component :is="icons[slot_.kind]" v-else :class="['mt-1 size-5 shrink-0', slot_.kind === 'next' || slot_.kind === 'off' || slot_.kind === 'none' ? 'text-muted-foreground' : 'text-ask']" />
      <div class="flex-1 [overflow-wrap:anywhere]">
        <p v-if="named" class="text-[13px] text-muted-foreground">{{ slot_.project.name }}</p>
        <h2 ref="heading" tabindex="-1" class="font-semibold text-xl leading-7 tracking-tight outline-none">{{ title }}</h2>
        <p class="mt-0.5 text-muted-foreground text-sm leading-5">{{ says }}</p>
        <p v-if="slot_.kind === 'live' && task" class="mt-2 flex flex-wrap items-center gap-x-4 text-[13px]"><span>Time <span class="data" data-time>{{ span(timeUsed(task)) }}</span> of <span class="data">{{ span(s!.limits.ms) }}</span></span><StepNow v-if="step" :step="step" /></p>
        <p v-if="last" class="mt-2 text-[13px]"><RouterLink :to="briefAt(last.id)" class="open tap inline-flex items-center" data-to-last><span>Read the last one: {{ last.title }}</span></RouterLink></p>
      </div>
    </div>
    <div class="flex flex-wrap gap-2 max-md:pl-8">
      <Button v-if="task" size="sm" :variant="slot_.kind === 'asks' ? 'default' : 'outline'" as-child><RouterLink :to="`/projects/${slot_.project.id}/${task.threadId}`" data-to-thread>{{ slot_.kind === 'asks' ? 'Answer' : 'Open the thread' }}<ArrowRightIcon class="size-3.5" /></RouterLink></Button>
      <RunNow v-if="s && slot_.kind === 'failed' && s.agent" :project="slot_.project.id" :schedule="s" @started="focusHeading" />
      <Button v-if="s" size="sm" variant="outline" as-child><RouterLink :to="scheduleAt(slot_.project.id, s.id)" data-to-schedule>Open the schedule</RouterLink></Button>
    </div>
  </section>
</template>
