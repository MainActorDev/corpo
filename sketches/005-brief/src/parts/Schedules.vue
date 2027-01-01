<script setup lang="ts">
import type { AgentsAnswer, SchedulesAnswer, SkillsAnswer } from '../../../../server/src/api-types.ts'
import type { CatalogueAnswer } from '../missing'
import Loading from '@web/parts/Loading.vue'
import NotFound from '@web/parts/NotFound.vue'
import { dollars } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { scheduleAt, schedulesAt } from '../place'
import ScheduleBody from './ScheduleBody.vue'
import ScheduleForm from './ScheduleForm.vue'
import ScheduleList from './ScheduleList.vue'

/** What design A shows on a page and design B in the panel: the list, one schedule, or the form. `which` is "all", "new" or an id. */
const props = defineProps<{ project: string, which: string, edit?: boolean, from?: string }>()
const router = useRouter()
const answer = useAnswer<SchedulesAnswer>(() => `/api/projects/${encodeURIComponent(props.project)}/schedules`)
const s = computed(() => answer.data?.schedules.find(x => x.id === props.which))
const mode = computed(() => props.which === 'new' ? 'new' : props.which === 'all' ? 'list' : !s.value ? 'missing' : props.edit ? 'edit' : 'one')

// A new schedule that starts from a plugin: its words, and the agent that has its skill already.
const catalogue = useAnswer<CatalogueAnswer>(() => props.from ? '/api/catalogue' : null)
const skills = useAnswer<SkillsAnswer>(() => props.from ? '/api/skills' : null)
const agents = useAnswer<AgentsAnswer>(() => props.from ? '/api/agents' : null)
const ready = computed(() => !props.from || catalogue.data && skills.data && agents.data)
const start = computed(() => {
  const x = catalogue.data?.plugins.find(p => p.id === props.from)?.suggested
  return x ? { title: x.title, instructions: x.instructions, time: x.time, days: [...x.days], minutes: x.limits.ms / 60_000, money: dollars(x.limits.micros), agentId: skills.data?.skills.find(k => k.id === props.from)?.agents[0]?.id ?? '' } : undefined
})

const box = ref<HTMLElement | null>(null)
let last = ''
/** After a step the part that was used is gone, and the focus goes to what took its place. */
watch([mode, () => !!answer.data], async ([now, there], [was]) => {
  if (!there)
    return
  const to = now === 'one' ? last === 'edit' ? '[data-edit]' : '[data-schedule-title]' : now === 'list' ? '[data-list-title]' : ''
  const moved = last !== '' || was === undefined
  last = now
  await nextTick()
  if (moved && to)
    box.value?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <div ref="box" class="flex flex-col" :data-schedules="mode">
    <Loading v-if="!answer.data || !ready" :problem="answer.problem" @retry="answer.reload" />
    <ScheduleForm v-else-if="mode === 'new' || mode === 'edit'" :key="`${mode} ${which}`" class="min-h-0 flex-1" :project="project" :schedule="mode === 'edit' ? s : undefined" :start="start" @saved="id => router.push(scheduleAt(project, id))" @cancel="router.push(mode === 'new' ? schedulesAt(project) : scheduleAt(project, which))" />
    <div v-else class="flex-1 overflow-y-auto">
      <ScheduleList v-if="mode === 'list'" :project="project" :answer="answer.data" />
      <ScheduleBody v-else-if="s" :key="s.id" :project="project" :schedule="s" :answer="answer.data" @removed="router.push(schedulesAt(project))" />
      <NotFound v-else what="There is no such schedule." :to="schedulesAt(project)" back="Open the schedules" />
    </div>
  </div>
</template>
