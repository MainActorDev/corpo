<script setup lang="ts">
import type { BriefInfo, ScheduleInfo, ThreadAnswer } from '../../../../server/src/api-types.ts'
import { span } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed } from 'vue'
import { scheduleAt } from '../place'
import { costOf, timeUsed } from '../state'

/** How a brief was made: agent, skill, time, cost, and the ways to the thread and the schedule. What the agent has is changed on its own page. */
const props = defineProps<{ brief: BriefInfo, schedule: ScheduleInfo | null, list?: boolean }>()
const answer = useAnswer<ThreadAnswer>(() => `/api/threads/${props.brief.threadId}`)
const task = computed(() => answer.data?.task)
const skill = computed(() => task.value?.skills.find(s => s.opened || s.use === 'always'))
const link = 'open tap inline-flex items-center text-foreground'
</script>

<template>
  <div v-if="task" :class="['text-[13px] text-muted-foreground [overflow-wrap:anywhere]', list ? 'space-y-1 px-4 pb-3' : 'flex flex-wrap items-center gap-x-5 gap-y-1 border-t px-4 py-2.5']" data-run-line>
    <p><RouterLink :to="`/company/${task.agent.id}`" :class="link" data-to-agent>{{ task.agent.name }}</RouterLink> <template v-if="skill">uses the skill <RouterLink :to="`/company/skills/${skill.id}`" :class="link">{{ skill.name }}</RouterLink></template><template v-else>wrote it</template></p>
    <p>Time <span class="data text-foreground" data-time>{{ span(timeUsed(task)) }}</span><span class="ml-5">Cost <span class="data text-foreground" data-cost>{{ costOf(task.used) }}</span></span></p>
    <p class="flex flex-wrap gap-x-5"><RouterLink :to="`/projects/${brief.projectId}/${brief.threadId}`" :class="link" data-to-thread>Open the thread</RouterLink><RouterLink v-if="schedule && !list" :to="scheduleAt(brief.projectId, schedule.id)" :class="link" data-to-schedule>Open the schedule</RouterLink></p>
  </div>
</template>
