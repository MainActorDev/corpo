<script setup lang="ts">
import type { LimitsAnswer, NewScheduleAnswer, PluginsAnswer, ScheduleInfo, ScheduleSavedAnswer } from '../../../../server/src/api-types.ts'
import type { Field, ScheduleDraft, Wrong } from '../schedule-form'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import Ask from '@web/parts/Ask.vue'
import Failed from '@web/parts/Failed.vue'
import Loading from '@web/parts/Loading.vue'
import Pick from '@web/parts/Pick.vue'
import Stepper from '@web/parts/Stepper.vue'
import { announce } from '@web/state/announce'
import { useLeaving } from '@web/state/leaving'
import { changed, useAnswer } from '@web/state/live'
import { useSending } from '@web/state/sending'
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { jumping, scene } from '../place'
import { draftOf, emptyDraft, fieldsOf } from '../schedule-form'
import { scheduleTouches, weekdays, zoneWord } from '../state'

/** Everything a schedule holds, as fields. The same for a new one and for a change, on a page and in the panel. */
const props = defineProps<{ project: string, schedule?: ScheduleInfo, start?: Partial<ScheduleDraft> }>()
const emit = defineEmits<{ saved: [id: string], cancel: [] }>()
const id = useId()
const limits = useAnswer<LimitsAnswer>('/api/limits')
/** The agents that can have plugins are the same that can have a schedule: not the Coordinator and not the Designer. */
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const agents = computed(() => plugins.data?.plugins[0]?.agents ?? [])
const first = (): ScheduleDraft => props.schedule ? draftOf(props.schedule, !!props.schedule.agent) : { ...emptyDraft(Intl.DateTimeFormat().resolvedOptions().timeZone), ...props.start }
const from = JSON.stringify(first())
const d = ref<ScheduleDraft>(JSON.parse(from) as ScheduleDraft)
const wrong = ref<Wrong | null>(null)
const bad = (f: Field) => wrong.value?.field === f
const marks = (f: Field) => ({ 'aria-invalid': bad(f) || undefined, 'aria-describedby': bad(f) ? `${id}-wrong` : undefined })
watch(d, () => { wrong.value = null }, { deep: true })
const zones = [...new Set([d.value.timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort().map(z => [z, zoneWord(z)] as const)
const flip = (n: number) => { d.value.days = d.value.days.includes(n) ? d.value.days.filter(x => x !== n) : [...d.value.days, n] }

const { busy, problem, send } = useSending(() => `schedule:${props.schedule?.id ?? `new:${props.project}`}`)
let saved = false
const leaving = useLeaving(() => !saved && !jumping.value && JSON.stringify(d.value) !== from, () => {})
const form = ref<HTMLElement | null>(null)
async function say(w: Wrong) {
  wrong.value = w
  await nextTick()
  form.value?.querySelector<HTMLElement>(`[data-field="${w.field}"] :is(input, textarea, select, button)`)?.focus()
}
async function save() {
  if (!limits.data)
    return
  const fields = fieldsOf(d.value, limits.data.bounds)
  if ('field' in fields)
    return say(fields)
  const done = props.schedule ? await send<ScheduleSavedAnswer>(`/api/schedules/${props.schedule.id}`, { basedOn: props.schedule.version, ...fields }) : await send<NewScheduleAnswer>(`/api/projects/${props.project}/schedules`, fields)
  if (!done)
    return
  saved = true
  changed(scheduleTouches(props.project), done.asOf)
  announce('The schedule is saved')
  emit('saved', props.schedule?.id ?? (done as NewScheduleAnswer).scheduleId)
}
onMounted(async () => {
  // This screen of the sketch opens with a field that is not right.
  if (scene.value === 'wrong') {
    d.value.money = '500'
    await nextTick()
    if (limits.data) void save()
    else watch(() => limits.data, () => void save(), { once: true })
  }
  else form.value?.querySelector<HTMLElement>('[data-field=title] input')?.focus({ preventScroll: true })
})
const row = 'flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2 text-[13px]'
const says = 'w-full text-[13px] text-bad'
</script>

<template>
  <div class="flex flex-col" data-schedule-form>
    <form :id="`${id}-form`" ref="form" novalidate class="flex-1 overflow-y-auto" aria-label="Schedule" @submit.prevent="save">
      <div class="max-w-3xl">
        <div class="px-4 pt-3 pb-3" data-field="title"><Label :for="`${id}-title`" class="text-[13px]">Title</Label><Input :id="`${id}-title`" v-model="d.title" class="mt-1.5" maxlength="120" autocomplete="off" v-bind="marks('title')" /><p v-if="bad('title')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p></div>
        <div class="px-4 pb-3" data-field="agentId"><Label :for="`${id}-agent`" class="text-[13px]">Agent</Label><div class="mt-1.5"><Pick :id="`${id}-agent`" v-model="d.agentId" :options="[...d.agentId ? [] : [['', 'Choose an agent'] as const], ...agents.map(a => [a.id, a.name] as const)]" /></div><p v-if="bad('agentId')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p></div>
        <div class="px-4 pb-3" data-field="instructions"><Label :for="`${id}-text`" class="text-[13px]">Instructions</Label><Textarea :id="`${id}-text`" v-model="d.instructions" class="mt-1.5 min-h-28 text-sm max-md:text-base" maxlength="4000" v-bind="marks('instructions')" /><p v-if="bad('instructions')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p><p class="mt-1 text-muted-foreground text-xs">The agent gets this text at each start, as if you had written it in the chat.</p></div>
        <div class="divide-y divide-border/60 border-y">
          <div :class="row" data-field="time"><Label :for="`${id}-time`" class="font-normal text-[13px]">Time</Label><Input :id="`${id}-time`" v-model="d.time" type="time" class="w-32 font-mono" v-bind="marks('time')" /><p v-if="bad('time')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p></div>
          <div :class="row" data-field="days"><span>Days</span><div class="flex flex-wrap gap-1" role="group" aria-label="Days" :aria-describedby="bad('days') ? `${id}-wrong` : undefined"><button v-for="[n, name] in weekdays" :key="n" type="button" :aria-pressed="d.days.includes(n)" :aria-label="name" :class="['h-8 min-w-11 rounded-md border px-2 text-[13px] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:h-11', d.days.includes(n) ? 'border-foreground bg-foreground font-semibold text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground']" @click="flip(n)">{{ name.slice(0, 3) }}</button></div><p v-if="bad('days')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p></div>
          <div :class="row" data-field="timeZone"><Label :for="`${id}-zone`" class="font-normal text-[13px]">Time zone</Label><span class="w-64 max-md:w-full"><Pick :id="`${id}-zone`" v-model="d.timeZone" :options="zones" /></span></div>
          <div :class="row" data-field="minutes"><span>Most time for one run</span><Stepper v-if="limits.data" v-model="d.minutes" label="Most time for one run" :min="limits.data.bounds.taskMs.min / 60_000" :max="limits.data.bounds.taskMs.max / 60_000" /></div>
          <div :class="row" data-field="money"><Label :for="`${id}-money`" class="font-normal text-[13px]">Most money for one run</Label><span class="flex items-center gap-1.5"><span class="data text-muted-foreground" aria-hidden="true">$</span><Input :id="`${id}-money`" v-model="d.money" inputmode="decimal" maxlength="20" autocomplete="off" class="w-28 text-right font-mono text-[13px] max-md:text-base" v-bind="marks('money')" /></span><p v-if="bad('money')" :id="`${id}-wrong`" role="alert" :class="[says, 'text-right']">{{ wrong!.says }}</p></div>
        </div>
      </div>
      <Loading v-if="!limits.data" :problem="limits.problem" @retry="limits.reload" />
    </form>
    <div class="shrink-0 space-y-2 border-t bg-background px-4 py-2.5" data-edit-bar>
      <Failed :problem="problem" :busy="busy" what="Not saved. Your text is still here." @again="save" />
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2"><Button type="submit" :form="`${id}-form`" :disabled="busy || !limits.data">Save</Button><Button variant="ghost" @click="emit('cancel')">Cancel</Button><p class="min-w-48 flex-1 text-muted-foreground text-xs">{{ schedule ? 'Counts for runs that start after this.' : 'It is off until you switch it on.' }}</p></div>
    </div>
    <Ask :open="leaving.asking.value" title="Leave without saving?" says="What you changed is not saved, and it is lost when you leave." yes="Leave" no="Stay here" harm @update:open="leaving.answer(false)" @yes="leaving.answer(true)" />
  </div>
</template>
