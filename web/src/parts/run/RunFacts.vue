<script setup lang="ts">
import type { Step, TaskInfo } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { doing, elapsed, ended, modelOf, span, wordOf } from '../../state/format'
import { isCall } from '../../state/steps'
import Amounts from './Amounts.vue'
import StepNow from './StepNow.vue'
import StopTask from './StopTask.vue'

/** The run at a glance. First what it is doing and the time against its limit, then the counts, quieter. */
const props = defineProps<{ task: TaskInfo, steps: Step[] }>()
const running = computed(() => props.task.runningSince === null ? undefined : props.steps.findLast(s => s.state === 'running'))
const said = computed(() => ({
  working: props.task.runningSince === null ? 'Starts again soon' : doing(running.value), needs_you: 'Waits for your answer', stopped: 'Stopped by you', done: 'Finished', waiting: wordOf(props.task) ?? 'Not started', queued: 'Starts next',
})[props.task.state])
const calls = computed(() => props.steps.filter(isCall))
/** Why the backup works, in the words of its notice: "No credit at z.ai, so GLM goes on." without the end. */
const why = computed(() => {
  const said = props.steps.findLast(s => s.backup && !s.backup.back)?.target ?? ''
  const end = said.lastIndexOf(`, so ${props.task.backup?.model} `)
  return end < 0 ? said : `${said.slice(0, end)}.`
})
const failed = computed(() => calls.value.filter(s => s.state === 'failed').length)
</script>

<template>
  <div class="shrink-0 border-b" data-facts>
    <div class="flex items-center gap-x-5 gap-y-2 px-4 pt-3 pb-2.5 max-md:flex-wrap max-md:px-3">
      <div class="flex-1 max-md:basis-full"><p class="truncate font-medium text-[15px] leading-5" data-doing>{{ said }}</p><StepNow v-if="running" bare :step="running" class="mt-0.5" /></div>
      <p class="shrink-0 md:text-right"><span class="sr-only">Time used </span><span class="data block font-medium text-lg! leading-5!" data-elapsed>{{ span(elapsed(task)) }}</span><span class="data mt-0.5 block text-muted-foreground">limit {{ span(task.limit.ms) }}</span></p>
      <StopTask v-if="!ended(task.state)" :task="task" />
    </div>
    <div class="data flex flex-wrap items-center gap-x-4 px-4 pb-2 text-muted-foreground max-md:px-3">
      <span class="[overflow-wrap:anywhere] md:hidden" data-model-now>{{ modelOf(task) }}</span>
      <Amounts :task="task" :step="running" />
      <span data-field="calls">{{ calls.length }} tool {{ calls.length === 1 ? 'call' : 'calls' }}<span v-if="failed" class="text-bad">, {{ failed }} failed</span></span>
    </div>
    <p v-if="task.backup" class="px-4 pb-2 text-muted-foreground text-xs [overflow-wrap:anywhere] max-md:px-3" data-on-backup><span class="text-foreground">On its backup model {{ task.backup.model }}.</span> {{ why }}</p>
  </div>
</template>
