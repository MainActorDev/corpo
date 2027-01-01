<script setup lang="ts">
import type { RemovedAnswer, ScheduleInfo, SchedulesAnswer } from '../../../../server/src/api-types.ts'
import { CalendarClockIcon, CircleAlertIcon, EllipsisIcon, PauseCircleIcon, PencilIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import Ask from '../../parts/Ask.vue'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import Toggle from '../../parts/Toggle.vue'
import { announce } from '../../state/announce'
import { elapsed, money, span, timeOf, when } from '../../state/format'
import { changed } from '../../state/live'
import { useSaved } from '../../state/saved'
import { useSending } from '../../state/sending'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { amount } from '../../state/models'
import { lateWord, planWord, resultOf, runDay, scheduleAt, scheduleTouches, zoneWord } from '../../state/schedules'
import RunNow from './RunNow.vue'

/** One schedule, built like the profile of an agent. With room it has two columns. */
const props = defineProps<{ project: string, schedule: ScheduleInfo, answer: SchedulesAnswer }>()
const emit = defineEmits<{ removed: [] }>()
const router = useRouter()
const s = computed(() => props.schedule)
const box = ref<HTMLElement | null>(null)
const focusOn = (what: string) => void nextTick(() => box.value?.querySelector<HTMLElement>(what)?.focus())
const switching = useSaved<boolean>(`switch-schedule:${props.schedule.id}`, () => props.answer, () => props.schedule.on, on => [`/api/schedules/${props.schedule.id}/switch`, { on }], scheduleTouches(props.project))
async function flip(on: boolean) {
  await switching.set(on)
  if (!switching.problem.value)
    announce(on ? `${s.value.title} is on` : `${s.value.title} is off`)
}
/** "Run now" goes off, and the focus with it. It goes on to the new run as soon as that is in the table. */
const started = ref('')
watch(() => started.value && s.value.runs.some(r => r.task?.taskId === started.value), (there) => {
  if (!there)
    return
  focusOn(`[data-run-task="${started.value}"]`)
  started.value = ''
})
const edit = () => router.push(scheduleAt(props.project, s.value.id, true))

const asking = ref(false)
const remover = useSending(() => `remove-schedule:${props.schedule.id}`)
async function remove() {
  const { title } = s.value
  const done = await remover.send<RemovedAnswer>(`/api/schedules/${s.value.id}/remove`)
  if (!done)
    return
  asking.value = false
  announce(`${title} is removed`)
  emit('removed')
  changed(scheduleTouches(props.project), done.asOf)
}
function backToMenu(e: Event) {
  e.preventDefault()
  focusOn('[data-more]')
}

const f = computed(() => s.value.forecast)
const perMonth = (micros: number | null) => micros === null ? 'Not known' : money(micros)
const costs = computed(() => [
  { name: 'Highest', value: perMonth(f.value.highestMicros), note: f.value.highestMicros === null ? 'The model of its agent has no price.' : `${f.value.runs} runs with ${money(s.value.limits.micros)} each` },
  { name: 'Expected', value: perMonth(f.value.expectedMicros), note: f.value.highestMicros === null ? '' : f.value.expectedMicros === null ? 'Known after the first finished run' : 'From its last finished runs' },
  { name: 'Limit of a day', value: money(f.value.dayLimitMicros), note: 'For all work in Corpo together' },
])
const facts = computed(() => [['Agent', ''], ['Time', s.value.time], ['Time zone', zoneWord(s.value.timeZone)], ['Most time', `${s.value.limits.ms / 60_000} min for one run`], ['Most money', `${money(s.value.limits.micros)} for one run`], ['Made by', `${s.value.by ?? 'Corpo'}, ${when(s.value.createdAt)}`]])
const fact = 'flex min-h-7 items-center gap-3 px-4 text-[13px] max-md:min-h-9'
/** The month stands beside the switch for as long as it is off, so also before the first time. */
const before = computed(() => f.value.highestMicros === null ? 'The cost of a month is not known' : `Costs at most ${money(f.value.highestMicros)} a month`)
</script>

<template>
  <div ref="box" class="@container" :data-schedule="s.id">
    <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
      <span class="flex size-10 shrink-0 items-center justify-center rounded-md border bg-card"><CalendarClockIcon class="size-5" :stroke-width="1.75" /></span>
      <div class="min-w-48 flex-1 [overflow-wrap:anywhere]"><h2 tabindex="-1" class="font-semibold text-lg leading-6 tracking-tight outline-none" data-schedule-title>{{ s.title }}</h2><p class="text-[13px] text-muted-foreground leading-5">{{ planWord(s) }}, {{ zoneWord(s.timeZone) }}</p></div>
      <div class="flex items-center gap-1.5">
        <RunNow :project="project" :schedule="s" @started="id => started = id" />
        <Button size="sm" variant="outline" data-edit @click="edit"><PencilIcon class="size-3.5" />Edit</Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child><Button size="icon-sm" variant="outline" aria-label="More for this schedule" data-more><EllipsisIcon /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-48"><DropdownMenuItem data-remove @select="asking = true"><Trash2Icon />Remove</DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>

    <section v-if="s.paused" class="border-b bg-ask/[0.06] px-4 py-3" data-paused><h3 class="flex items-center gap-2 font-semibold text-sm"><PauseCircleIcon class="size-4 shrink-0 text-ask" />Corpo paused it {{ when(s.paused.at) }}</h3><p class="mt-0.5 max-w-2xl text-[13px] text-muted-foreground">Three days in a row did not end well. Look at the runs below, then switch it on again.</p></section>
    <section v-if="s.agent && s.agentPaused" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-agent-paused><div class="min-w-56 flex-1 [overflow-wrap:anywhere]"><h3 class="flex items-center gap-2 font-semibold text-sm"><CircleAlertIcon class="size-4 shrink-0 text-ask" />Its agent is paused</h3><p class="mt-0.5 text-[13px] text-muted-foreground">Nothing starts until you end the pause of {{ s.agent.name }}.</p></div><Button size="sm" as-child><RouterLink :to="`/company/${s.agent.id}`">Open the agent</RouterLink></Button></section>
    <section v-if="!s.agent" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-no-agent><div class="min-w-56 flex-1"><h3 class="flex items-center gap-2 font-semibold text-sm"><CircleAlertIcon class="size-4 shrink-0 text-ask" />Its agent was removed</h3><p class="mt-0.5 text-[13px] text-muted-foreground">Nothing starts until you choose another agent.</p></div><Button size="sm" @click="edit">Choose an agent</Button></section>

    <div class="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2 text-[13px]" data-switch-row>
      <p class="min-w-40 flex-1"><template v-if="s.on && s.nextAt"><span class="text-muted-foreground">Next start</span> <span class="data font-medium text-[13px]!" data-next>{{ when(s.nextAt) }}</span></template><template v-else-if="!s.on"><span class="font-medium">{{ s.paused ? 'Paused.' : 'Off.' }}</span> <span class="text-muted-foreground">Nothing starts until you switch it on{{ s.paused ? ' again' : '' }}.</span></template></p>
      <p v-if="!s.on" class="font-medium" data-month-before>{{ before }}</p>
      <Toggle :model-value="switching.value.value" :label="`Start ${s.title} at its time`" @update:model-value="flip" />
      <Failed :problem="switching.problem.value" :busy="switching.busy.value" what="Not changed." class="w-full" @again="switching.again" />
    </div>

    <div class="grid @4xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div class="@4xl:border-r">
        <section data-name="Runs">
          <Head title="Last runs" as="h3" :count="s.runs.length" />
          <p v-if="!s.runs.length" class="px-4 pb-3 text-[13px] text-muted-foreground">It has not run yet. Run now tries it once.</p>
          <table v-else class="rows">
            <thead><tr><th>Day</th><th>Result</th><th class="num">Time</th><th class="num">Cost</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in s.runs" :key="r.task?.taskId ?? `${r.day}-${i}`" class="h-12" :data-run="r.result">
                <td class="w-full max-w-0 whitespace-normal! py-1!">
                  <RouterLink v-if="r.task" :to="`/projects/${project}/${r.task.threadId}`" class="open tap inline-flex items-center font-medium" :data-run-task="r.task.taskId" :aria-label="`${runDay(r)}, open the thread`">{{ runDay(r) }}</RouterLink><span v-else class="font-medium">{{ runDay(r) }}</span>
                  <span class="block text-muted-foreground text-xs">{{ r.reason ?? (lateWord(r) || (r.day && r.startedAt ? `Started ${timeOf(r.startedAt)}` : 'Started with Run now')) }}</span>
                </td>
                <td><StatusLabel v-bind="resultOf(r)" /></td>
                <td class="num data" data-run-time>{{ r.task ? span(elapsed(r.task)) : '' }}</td>
                <td class="num data" data-run-cost>{{ r.task ? amount(r.task.used.costMicros, r.task.used.measured, money) : '' }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
      <aside class="divide-y max-@4xl:border-t">
        <section class="pb-2" data-name="Cost"><Head title="Cost of a month" as="h3" /><dl><div v-for="c in costs" :key="c.name" class="flex min-h-10 items-center gap-3 px-4 py-1 text-[13px]"><dt class="flex-1">{{ c.name }}<span v-if="c.note" class="block text-muted-foreground text-xs">{{ c.note }}</span></dt><dd class="data font-medium text-[13px]!" :data-month="c.name">{{ c.value }}</dd></div></dl></section>
        <section class="pb-3" data-name="Instructions"><Head title="Instructions" as="h3" /><p class="whitespace-pre-wrap px-4 text-[13px] leading-5 [overflow-wrap:anywhere]">{{ s.instructions }}</p></section>
        <section class="pb-2" data-name="Settings"><Head title="About this schedule" as="h3" /><dl><div v-for="[k, v] in facts" :key="k" :class="fact"><dt class="w-24 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="[overflow-wrap:anywhere]"><template v-if="k !== 'Agent'">{{ v }}</template><RouterLink v-else-if="s.agent" :to="`/company/${s.agent.id}`" class="open tap inline-flex items-center">{{ s.agent.name }}</RouterLink><template v-else>Removed</template></dd></div></dl></section>
      </aside>
    </div>
    <Ask v-model:open="asking" :title="`Remove ${s.title}?`" says="Nothing starts by itself any more. Its runs and their results stay. This cannot be undone." yes="Remove" harm :busy="remover.busy.value" :problem="remover.problem.value" failed="Not removed." @yes="remove" @closed="backToMenu" />
  </div>
</template>
