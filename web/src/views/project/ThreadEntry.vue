<script setup lang="ts">
import type { AgentInfo, ThreadAnswer, ThreadLine } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { ended, timeOf } from '../../state/format'
import { useAnswer } from '../../state/live'
import { lastWords, placed } from '../../state/steps'
import AgentMessage from '../../parts/AgentMessage.vue'
import LiveWork from '../../parts/LiveWork.vue'
import Amounts from '../../parts/run/Amounts.vue'
import FileRow from '../../parts/run/FileRow.vue'
import StepNow from '../../parts/run/StepNow.vue'
import ThreadLink from '../../parts/ThreadLink.vue'

/** One thread in the project chat: the run in one line, what it does or made, and the way in. */
const props = defineProps<{ project: string, line: ThreadLine & { task: NonNullable<ThreadLine['task']> }, active?: boolean, given: AgentInfo[] }>()
/** The list of the project has no files, steps or question texts, so each thread is asked for its own. */
const answer = useAnswer<ThreadAnswer>(() => `/api/threads/${props.line.id}`)
const task = computed(() => props.line.task)
const more = computed(() => answer.data)
const path = computed(() => `/projects/${props.project}/${props.line.id}`)
const waits = computed(() => task.value.waitsFor.filter(w => !w.arrived))
const note = computed(() => task.value.state !== 'waiting' || !waits.value.length ? undefined : waits.value.some(w => w.state === 'stopped') ? 'Its files will not come' : `Waits for ${waits.value.map(w => w.title).join(', ')}`)
const text = computed(() => task.value.state === 'done' && more.value ? lastWords(more.value.steps) : '')
/** Only the newest version of each file. The thread has the others. */
const files = computed(() => (more.value?.files ?? []).filter((f, i, all) => !all.slice(i + 1).some(x => x.path === f.path)))
</script>

<template>
  <AgentMessage :name="task.agent.name" :time="timeOf(ended(task.state) ? task.updatedAt : line.createdAt)" :text="text" :data-entry="line.id" :data-state="task.state">
    <div class="mt-1 shrink-0 divide-y overflow-hidden rounded-md border bg-card">
      <p v-if="task.state !== 'waiting'" class="data flex min-h-8 flex-wrap items-center gap-x-3 px-3 text-muted-foreground max-md:py-1.5" data-runline><Amounts :task="task" :step="line.currentStep" model time /></p>
      <div v-if="line.currentStep" class="flex min-h-8 items-center px-3"><StepNow :step="line.currentStep" /></div>
      <template v-if="!active">
        <LiveWork v-if="task.state === 'working' && more" :steps="placed(more.steps)" class="h-45" />
        <div v-else-if="task.state === 'needs_you' && more?.question" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
          <span class="min-w-40 flex-1 text-balance font-semibold text-sm leading-snug [overflow-wrap:anywhere]">{{ more.question.text }}</span>
          <Button size="sm" variant="outline" class="h-7" as-child><RouterLink :to="path">Answer</RouterLink></Button>
        </div>
      </template>
      <FileRow v-for="f in files" :key="f.versionId" :file="f" :thread="path" :by="task.agent" :given="given" />
      <ThreadLink :project="project" :thread="line" :active="active" :note="note" />
    </div>
  </AgentMessage>
</template>
