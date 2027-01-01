<script setup lang="ts">
import type { PluginsAnswer, ProjectAnswer, SchedulesAnswer } from '../../../server/src/api-types.ts'
import { ArrowLeftIcon } from '@lucide/vue'
import { until, useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAnswer } from '../state/live'
import { scheduleAt, schedulesAt } from '../state/schedules'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import ProjectBar from './project/ProjectBar.vue'
import ScheduleBody from './schedule/ScheduleBody.vue'
import ScheduleForm from './schedule/ScheduleForm.vue'
import ScheduleList from './schedule/ScheduleList.vue'

/** The third tab of a project: the list, a page for each schedule, and the form. `which` is "new" or an id. */
const props = defineProps<{ project: string, which?: string }>()
const route = useRoute()
const router = useRouter()
const base = computed(() => `/api/projects/${encodeURIComponent(props.project)}`)
const about = useAnswer<ProjectAnswer>(base)
const answer = useAnswer<SchedulesAnswer>(() => `${base.value}/schedules`)
const missing = computed(() => ['not_found', 'bad_input'].includes(answer.problem?.code ?? ''))
const s = computed(() => answer.data?.schedules.find(x => x.id === props.which))
const edit = computed(() => route.query.edit === '1')
/** A plugin sent the owner here, and the form starts with what it suggests. */
const from = computed(() => props.which === 'new' && typeof route.query.from === 'string' ? route.query.from : '')
const plugins = useAnswer<PluginsAnswer>(() => from.value ? '/api/plugins' : null)
const plugin = computed(() => plugins.data?.plugins.find(p => p.id === from.value && p.schedule))
const agent = computed(() => typeof route.query.agent === 'string' ? route.query.agent : '')
const mode = computed(() => !props.which ? answer.data?.schedules.length === 0 ? 'empty' : 'list' : props.which === 'new' ? 'new' : !s.value ? 'missing' : edit.value ? 'edit' : 'one')
useTitle(() => `${mode.value === 'new' ? 'New schedule' : s.value?.title ?? 'Schedules'} - Corpo`)

/** Without this the page would show the old plan for a moment, or say that the new one does not exist. */
async function saved(id: string, version: number) {
  await until(() => answer.data?.schedules.some(x => x.id === id && x.version >= version)).toBe(true, { timeout: 3000 })
  await router.push(scheduleAt(props.project, id))
}

const box = ref<HTMLElement | null>(null)
let last = ''
const isList = (m: string) => m === 'list' || m === 'empty'
/** After a step the part that was used is gone, and the focus goes to what took its place. */
watch([mode, () => !!answer.data], async ([now, there]) => {
  if (!there)
    return
  const to = now === 'one' ? last === 'edit' ? '[data-edit]' : '[data-schedule-title]' : isList(now) ? '[data-list-title]' : ''
  const moved = last !== '' && !(isList(last) && isList(now))
  last = now
  await nextTick()
  if (to && (moved || document.activeElement === document.body))
    box.value?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <main ref="box" class="flex flex-col" data-name="Schedules" :data-schedules="mode">
    <ProjectBar :project="missing ? undefined : project" tab="schedules" :name="missing ? 'Project' : about.data?.project.name ?? ''" />
    <NotFound v-if="missing" what="There is no such project." to="/projects" back="Open the projects" />
    <template v-else>
      <p v-if="which" class="flex min-h-9 shrink-0 items-center border-b px-4 text-[13px]"><RouterLink :to="mode === 'edit' ? scheduleAt(project, which) : schedulesAt(project)" class="tap flex items-center gap-1.5 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" data-back><ArrowLeftIcon class="size-3.5" />{{ mode === 'edit' ? 'Back to the schedule' : 'All schedules' }}</RouterLink></p>
      <Loading v-if="!answer.data || from && !plugins.data" :problem="answer.problem ?? plugins.problem" @retry="() => { answer.reload(); plugins.reload() }" />
      <ScheduleForm v-else-if="mode === 'new' || mode === 'edit'" :key="`${mode} ${which}`" class="min-h-0 flex-1" :project="project" :schedule="mode === 'edit' ? s : undefined" :from="plugin" :agent="plugin ? agent : undefined" @saved="saved" @reload="answer.reload" @cancel="router.push(mode === 'new' ? schedulesAt(project) : scheduleAt(project, which!))" />
      <div v-else class="min-h-0 flex-1 overflow-y-auto">
        <ScheduleList v-if="isList(mode)" :project="project" :answer="answer.data" />
        <ScheduleBody v-else-if="s" :key="s.id" :project="project" :schedule="s" :answer="answer.data" @removed="router.push(schedulesAt(project))" />
        <NotFound v-else what="There is no such schedule." :to="schedulesAt(project)" back="Open the schedules" />
      </div>
    </template>
  </main>
</template>
