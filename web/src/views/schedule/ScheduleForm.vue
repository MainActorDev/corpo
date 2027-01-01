<script setup lang="ts">
import type { LimitsAnswer, NewScheduleAnswer, PluginInfo, PluginsAnswer, ScheduleInfo, ScheduleSavedAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { useKept } from '../../state/agents'
import { announce } from '../../state/announce'
import { useLeaving } from '../../state/leaving'
import { changed, useAnswer } from '../../state/live'
import { draftOfSchedule, fieldsOfSchedule, newSchedule, scheduleChanges, scheduleTouches, weekdays, zoneWord, type ScheduleDraft, type ScheduleField, type WrongField } from '../../state/schedules'
import { useSending } from '../../state/sending'
import Ask from '../../parts/Ask.vue'
import Failed from '../../parts/Failed.vue'
import Loading from '../../parts/Loading.vue'
import Pick from '../../parts/Pick.vue'
import { useCopy } from '../../parts/run/copy'
import Stepper from '../../parts/Stepper.vue'

/** Everything a schedule holds, as fields. The same for a new one and for a change. */
const props = defineProps<{ project: string, schedule?: ScheduleInfo, from?: PluginInfo, agent?: string }>()
const emit = defineEmits<{ saved: [id: string, version: number], cancel: [], reload: [] }>()
const id = useId()
const box = ref<HTMLElement | null>(null)
const focusOn = (what: string) => void nextTick(() => box.value?.querySelector<HTMLElement>(what)?.focus({ preventScroll: true }))
const limits = useAnswer<LimitsAnswer>('/api/limits')
/** The agents that can have plugins are the same that can have a schedule: not the Coordinator and not the Designer. */
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const agents = computed(() => plugins.data?.plugins[0]?.agents ?? [])
function reload() {
  limits.reload()
  plugins.reload()
}

/** What is typed, what it started from, and the version that this was. It survives a reload and a new sign-in. */
const name = `schedule:${props.schedule?.id ?? `new:${props.project}${props.from ? `:${props.from.id}` : ''}`}`
const kept = useKept<{ basedOn: number, from: ScheduleDraft, now: ScheduleDraft }>(name)
const draft = () => props.schedule ? draftOfSchedule(props.schedule) : newSchedule(props.from?.schedule, props.agent)
const begin = () => { kept.value = { basedOn: props.schedule?.version ?? 0, from: draft(), now: draft() } }
if (!kept.value)
  begin()
const d = computed(() => kept.value!.now)
const wrong = ref<WrongField | null>(null)
const bad = (f: ScheduleField) => wrong.value?.field === f
const marks = (f: ScheduleField) => ({ 'aria-invalid': bad(f) || undefined, 'aria-describedby': bad(f) ? `${id}-wrong` : undefined })
watch(() => kept.value?.now, () => { wrong.value = null }, { deep: true })
const zones = [...new Set([d.value.timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort().map(z => [z, zoneWord(z)] as const)
const flip = (n: number) => { d.value.days = d.value.days.includes(n) ? d.value.days.filter(x => x !== n) : [...d.value.days, n].sort() }

const { problem, send } = useSending(name)
/** Stays true after a save, until the page has left the form. */
const saving = ref(false)
const conflict = computed(() => problem.value?.code === 'changed')
const leaving = useLeaving(() => !saving.value && JSON.stringify(kept.value?.now) !== JSON.stringify(kept.value?.from), () => { kept.value = null })
async function save() {
  if (saving.value || !limits.data)
    return
  const fields = fieldsOfSchedule(d.value, limits.data.bounds)
  if ('field' in fields) {
    wrong.value = fields
    return focusOn(`[data-field="${fields.field}"] :is(input, textarea, select, button)`)
  }
  saving.value = true
  const done = props.schedule ? await send<ScheduleSavedAnswer>(`/api/schedules/${props.schedule.id}`, { basedOn: kept.value!.basedOn, ...fields }) : await send<NewScheduleAnswer>(`/api/projects/${props.project}/schedules`, fields)
  if (!done) {
    saving.value = false
    if (conflict.value)
      emit('reload')
    return focusOn('[data-edit-bar] [role=alert] button')
  }
  changed(scheduleTouches(props.project), done.asOf)
  announce(props.schedule ? 'The schedule is saved' : 'The schedule is saved. It is off until you switch it on')
  emit('saved', 'scheduleId' in done ? done.scheduleId : props.schedule!.id, 'version' in done ? done.version : 1)
}

const { copied, copy } = useCopy()
const typed = () => scheduleChanges(kept.value!.from, kept.value!.now, of => agents.value.find(a => a.id === of)?.name ?? '')
const dropping = ref(false)
function loadNew() {
  dropping.value = false
  problem.value = null
  begin()
  focusOn('[data-field=title] input')
}
onMounted(() => focusOn('[data-field=title] input'))
const row = 'flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2 text-[13px]'
const says = 'w-full text-[13px] text-bad'
</script>

<template>
  <div ref="box" class="flex flex-col" data-schedule-form>
    <form :id="`${id}-form`" v-if="kept" novalidate :inert="saving" class="flex-1 overflow-y-auto" aria-label="Schedule" @submit.prevent="save">
      <p v-if="from" class="border-b bg-inset px-4 py-2.5 text-[13px]" data-from-plugin>This is what the plugin {{ from.name }} suggests. Change what you like. Nothing is saved before you press Save.</p>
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
      <Loading v-if="!limits.data || !plugins.data" :problem="limits.problem ?? plugins.problem" @retry="reload" />
    </form>
    <div class="shrink-0 space-y-2 border-t bg-background px-4 py-2.5" data-edit-bar>
      <div v-if="conflict" role="alert" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]" data-conflict><p class="min-w-56 flex-1"><span class="font-medium text-bad">Not saved.</span> This schedule was changed in the meantime. Everything you typed is still here.</p><span class="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" @click="copy(typed())">{{ copied ? 'Copied' : 'Copy my text' }}</Button><Button size="sm" variant="outline" @click="dropping = true">Load the new version</Button></span></div>
      <Failed v-else :problem="problem" :busy="saving" what="Not saved. Your text is still here." @again="save" />
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2"><Button type="submit" :form="`${id}-form`" :disabled="saving || !limits.data">Save</Button><Button variant="ghost" @click="emit('cancel')">Cancel</Button><p class="min-w-48 flex-1 text-muted-foreground text-xs">{{ schedule ? 'Counts for runs that start after this.' : 'It is off until you switch it on.' }}</p></div>
    </div>
    <Ask v-model:open="dropping" title="Load the new version?" says="What you typed is dropped. Copy it first if you still need it." yes="Load it" harm :busy="schedule?.version === kept?.basedOn" @yes="loadNew" />
    <Ask :open="leaving.asking.value" title="Leave without saving?" says="What you changed is not saved, and it is lost when you leave." yes="Leave" no="Stay here" harm @update:open="leaving.answer(false)" @yes="leaving.answer(true)" />
  </div>
</template>
