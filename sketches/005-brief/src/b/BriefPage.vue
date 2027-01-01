<script setup lang="ts">
import type { BriefAnswer, BriefsAnswer, ProjectAnswer, SchedulesAnswer } from '../../../../server/src/api-types.ts'
import { ListIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import Head from '@web/parts/Head.vue'
import Loading from '@web/parts/Loading.vue'
import NotFound from '@web/parts/NotFound.vue'
import StatusLabel from '@web/parts/StatusLabel.vue'
import BackBar from '@web/shell/BackBar.vue'
import { atLeast } from '@web/size'
import { when } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed, nextTick, ref, watch } from 'vue'
import BriefText from '../parts/BriefText.vue'
import RunLine from '../parts/RunLine.vue'
import { scheduleAt } from '../place'
import { lateWord, planWord } from '../state'
import OlderBriefs from './OlderBriefs.vue'

/** Design B: a page made for reading. The older briefs on the left, the brief in the middle, how it was made on the right. */
const props = defineProps<{ brief: string }>()
const answer = useAnswer<BriefAnswer>(() => `/api/briefs/${encodeURIComponent(props.brief)}`)
const b = computed(() => answer.data?.brief)
const all = useAnswer<BriefsAnswer>(() => b.value && `/api/projects/${b.value.projectId}/briefs`)
const about = useAnswer<ProjectAnswer>(() => b.value && `/api/projects/${b.value.projectId}`)
const schedules = useAnswer<SchedulesAnswer>(() => b.value && `/api/projects/${b.value.projectId}/schedules`)
const run = computed(() => schedules.data?.schedules.flatMap(s => s.runs.map(r => ({ s, r }))).find(x => x.r.task?.taskId === b.value?.taskId))
/** The schedule that made it. Of an older one only the newest runs are known, so the agent decides. */
const schedule = computed(() => run.value?.s ?? schedules.data?.schedules.find(s => s.agentId === about.data?.threads.find(t => t.id === b.value?.threadId)?.task?.agent.id) ?? null)
const [roomForList, roomForRun] = [atLeast(1024), atLeast(1280)]
const menu = ref(false)
const box = ref<HTMLElement | null>(null)
watch(() => props.brief, async () => {
  menu.value = false
  await nextTick()
  box.value?.scrollTo({ top: 0 })
})
// A page that was just opened, or another brief from the list, starts at the title.
watch(() => b.value?.id, async (id) => {
  if (!id || menu.value)
    return
  await nextTick()
  box.value?.querySelector<HTMLElement>('[data-brief-title]')?.focus({ preventScroll: true })
}, { immediate: true })
function afterList(e: Event) {
  e.preventDefault()
  box.value?.querySelector<HTMLElement>('[data-brief-title]')?.focus({ preventScroll: true })
}
</script>

<template>
  <main class="flex flex-col" data-name="Brief">
    <BackBar :title="about.data?.project.name ?? 'Brief'" back="/" back-name="Back to Home"><Button v-if="b && !roomForList" size="sm" variant="ghost" data-open-list @click="menu = true"><ListIcon class="size-3.5" />All briefs</Button></BackBar>
    <NotFound v-if="answer.problem?.code === 'not_found'" what="There is no such brief." to="/" back="Open Home" />
    <Loading v-else-if="!b || !answer.data || !all.data" class="flex-1" :problem="answer.problem ?? all.problem" @retry="answer.reload" />
    <div v-else class="flex min-h-0 flex-1">
      <aside v-if="roomForList" class="w-64 shrink-0 overflow-y-auto border-r bg-inset" data-older-list><OlderBriefs :briefs="all.data.briefs" :current="b.id" /></aside>
      <div ref="box" class="flex-1 overflow-y-auto" data-reading>
        <BriefText :key="b.id" :brief="b" :answer="answer.data" look="read" :late="lateWord(run?.r)" />
        <div v-if="!roomForRun" class="mx-auto max-w-[42rem]"><RunLine :brief="b" :schedule="schedule" /></div>
      </div>
      <aside v-if="roomForRun" class="w-72 shrink-0 overflow-y-auto border-l" aria-label="How it was made" data-made>
        <section data-name="Run"><Head title="How it was made" as="h3" /><RunLine list :brief="b" :schedule="schedule" /></section>
        <section v-if="schedule" class="border-t pb-3" data-name="Schedule">
          <Head title="Schedule" as="h3"><StatusLabel v-if="schedule.paused" status="halted" word="Paused" /><span v-else class="text-muted-foreground text-xs">{{ schedule.on ? 'On' : 'Off' }}</span></Head>
          <div class="space-y-1 px-4 text-[13px] text-muted-foreground [overflow-wrap:anywhere]"><p class="text-foreground">{{ planWord(schedule) }}</p><p>{{ schedule.nextAt ? `Next start ${when(schedule.nextAt)}` : 'Nothing starts while it is off.' }}</p><p><RouterLink :to="scheduleAt(b.projectId, schedule.id)" class="open tap inline-flex items-center text-foreground" data-to-schedule>Open the schedule</RouterLink></p></div>
        </section>
      </aside>
    </div>
    <Sheet v-if="!roomForList && all.data && b" v-model:open="menu"><SheetContent side="left" class="w-80 max-w-[85vw] gap-0 overflow-y-auto" @close-auto-focus="afterList"><SheetTitle class="sr-only">All briefs</SheetTitle><SheetDescription class="sr-only">Open another brief</SheetDescription><OlderBriefs :briefs="all.data.briefs" :current="b.id" @same="menu = false" /></SheetContent></Sheet>
  </main>
</template>
