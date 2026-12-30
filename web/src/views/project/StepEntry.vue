<script setup lang="ts">
import type { DecidedInfo } from '../../../../server/src/api-types.ts'
import { ChevronRightIcon, UsersRoundIcon } from '@lucide/vue'
import { computed } from 'vue'
import { ended, statusOf, wordOf } from '../../state/format'
import AgentMessage from '../../parts/AgentMessage.vue'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import WebMark from '../../parts/WebMark.vue'
import type { ProjectAnswer } from '../../../../server/src/api-types.ts'

/** A step of the coordinator: why, who works next, and the way into each thread. */
const props = defineProps<{ project: string, step: DecidedInfo, name: string, time: string, threads: ProjectAnswer['threads'], active?: string }>()
/** The state of a task is newer in the list of the project, which changes with every step. */
const tasks = computed(() => props.step.tasks.map(t => ({ ...t, now: props.threads.find(x => x.id === t.threadId)?.task ?? null })))
const over = computed(() => tasks.value.every(t => ended(t.now?.state ?? t.state)))
</script>

<template>
  <AgentMessage :name="name" :time="time" :text="step.text" data-post-by="agent" :data-decided-step="step.nr">
    <WebMark v-if="step.untrusted" />
    <div class="mt-1 shrink-0 divide-y overflow-hidden rounded-md border bg-card" role="group" :aria-label="tasks.length > 1 ? 'Agents of this step' : 'Next'">
      <p v-if="tasks.length > 1" class="flex min-h-8 items-center gap-2 px-3 text-muted-foreground text-xs" data-together><UsersRoundIcon class="size-3.5 shrink-0" />{{ tasks.length }} agents {{ over ? 'worked' : 'work' }} at the same time</p>
      <RouterLink v-for="t in tasks" :key="t.taskId" :to="`/projects/${project}/${t.threadId}`" :data-next-thread="t.threadId" :aria-current="active === t.threadId || undefined" class="tap flex min-h-8 w-full items-center gap-2.5 px-3 py-1 text-left text-[13px] outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <RoleMark :name="t.agent.name" class="size-4.5" /><span class="flex-1 truncate"><span class="text-muted-foreground">{{ t.agent.name }}<span class="sr-only">: </span></span><span class="ml-2 font-medium">{{ t.title }}</span></span>
        <StatusLabel :status="statusOf[t.now?.state ?? t.state]" :word="t.now ? wordOf(t.now) : undefined" /><ChevronRightIcon class="size-3.5 shrink-0 text-muted-foreground" />
      </RouterLink>
    </div>
  </AgentMessage>
</template>
