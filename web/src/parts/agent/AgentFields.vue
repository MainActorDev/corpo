<script setup lang="ts">
import type { AgentDraft, FieldName, LimitBounds, LimitName, Wrong } from '../../state/agents'
import { ChevronDownIcon } from '@lucide/vue'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { ref, useId, watch } from 'vue'
import { limitNames, limitText, limitTitles, limitWord } from '../../state/agents'
import { lines } from '../../state/format'
import Pick from '../Pick.vue'
import Stepper from '../Stepper.vue'

/** Everything that a version of an agent holds, as fields. The same for a new agent and for a change. */
const d = defineModel<AgentDraft>({ required: true })
const props = defineProps<{ departments: readonly string[], bounds: LimitBounds, everyone: Record<LimitName, number>, wrong: Wrong | null, folded?: boolean }>()
const id = useId()
const more = ref(!props.folded)
// Something wrong must not hide behind a closed part.
watch(() => props.wrong, w => { if (w?.field === 'output') more.value = true }, { flush: 'sync' })
const bad = (f: FieldName) => props.wrong?.field === f
/** Ties a field to the line that says what is wrong with it. */
const marks = (f: FieldName) => ({ 'aria-invalid': bad(f) || undefined, 'aria-describedby': bad(f) ? `${id}-wrong` : undefined })
const pick = (k: LimitName, v: string) => { d.value.limits[k] = v === 'own' ? limitText(k, props.everyone[k]) : null }
const block = 'px-4 pb-3'
const row = 'flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-1.5 text-[13px]'
const says = 'mt-1 text-[13px] text-bad'
</script>

<template>
  <div>
    <div class="grid gap-x-4 pt-3 @2xl:grid-cols-2">
      <div :class="block" data-field="name"><Label :for="`${id}-name`" class="text-[13px]">Name</Label><Input :id="`${id}-name`" v-model="d.name" class="mt-1.5" maxlength="60" autocomplete="off" placeholder="For example, Event Planner" v-bind="marks('name')" /><p v-if="bad('name')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p></div>
      <div :class="block" data-field="department"><Label :for="`${id}-department`" class="text-[13px]">Department</Label><Input :id="`${id}-department`" v-model="d.department" class="mt-1.5" maxlength="40" autocomplete="off" :list="`${id}-departments`" placeholder="It can stay empty" /><datalist :id="`${id}-departments`"><option v-for="x in departments" :key="x" :value="x" /></datalist></div>
    </div>
    <div :class="block" data-field="about"><Label :for="`${id}-about`" class="text-[13px]">What it does, in one line</Label><Input :id="`${id}-about`" v-model="d.about" class="mt-1.5" maxlength="200" autocomplete="off" v-bind="marks('about')" /><p v-if="bad('about')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p><p class="mt-1 text-muted-foreground text-xs">The Coordinator chooses by this line.</p></div>
    <div :class="block" data-field="prompt">
      <div class="overflow-hidden rounded-md border bg-card focus-within:border-foreground/40">
        <p class="data flex min-h-8 items-center border-b px-3"><Label :for="`${id}-prompt`" class="flex-1 truncate font-normal text-xs">Instructions</Label><span class="text-muted-foreground">{{ lines(d.prompt).length }} {{ lines(d.prompt).length === 1 ? 'line' : 'lines' }}</span></p>
        <Textarea :id="`${id}-prompt`" v-model="d.prompt" class="code max-h-[60vh] min-h-72 resize-none rounded-none border-0 bg-transparent! px-3 py-2 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-inset max-md:text-base md:text-xs" placeholder="Write it like a note to a new colleague." v-bind="marks('prompt')" />
      </div>
      <p v-if="bad('prompt')" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong!.says }}</p>
    </div>
    <div class="divide-y divide-border/60 border-t">
      <div v-for="k in limitNames" :key="k" :class="row" :data-field="k">
        <span>{{ limitTitles[k] }}</span>
        <span class="flex flex-wrap items-center justify-end gap-2 max-md:w-full max-md:justify-start">
          <span class="w-72 max-md:w-full"><Pick :label="limitTitles[k]" :model-value="d.limits[k] === null ? 'all' : 'own'" :options="[['all', `The same as everyone (${limitWord(k, everyone[k])})`], ['own', 'Its own']]" @update:model-value="v => pick(k, v)" /></span>
          <template v-if="d.limits[k] !== null">
            <Stepper v-if="k === 'ms'" :label="`Its own ${limitTitles[k].toLowerCase()}`" :model-value="Number(d.limits[k])" :min="bounds[k].min / 60_000" :max="bounds[k].max / 60_000" @update:model-value="n => d.limits[k] = String(n)" />
            <span v-else class="flex items-center gap-1.5"><span v-if="k === 'micros'" class="data text-muted-foreground" aria-hidden="true">$</span><Input v-model="d.limits[k]!" :aria-label="`Its own ${limitTitles[k].toLowerCase()}, in ${k === 'micros' ? 'dollars' : 'tokens'}`" :inputmode="k === 'micros' ? 'decimal' : 'numeric'" maxlength="20" autocomplete="off" class="w-32 text-right font-mono text-[13px] max-md:text-base" v-bind="marks(k)" /></span>
          </template>
        </span>
        <p v-if="bad(k)" :id="`${id}-wrong`" role="alert" class="w-full text-[13px] text-bad">{{ wrong!.says }}</p>
      </div>
      <div v-if="folded"><button type="button" class="flex min-h-10 w-full items-center gap-2 px-4 text-left text-[13px] outline-none hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11" :aria-expanded="more" @click="more = !more"><ChevronDownIcon :class="['size-3.5 text-muted-foreground', !more && '-rotate-90']" />More</button></div>
      <div v-if="more" :class="row" data-field="output">
        <Label :for="`${id}-output`" class="font-normal text-[13px]">Longest answer</Label>
        <span class="flex items-center gap-1.5"><Input :id="`${id}-output`" v-model="d.output" inputmode="numeric" maxlength="20" autocomplete="off" class="w-32 text-right font-mono text-[13px] max-md:text-base" v-bind="marks('output')" /><span class="data text-muted-foreground">tokens</span></span>
        <p v-if="bad('output')" :id="`${id}-wrong`" role="alert" class="w-full text-[13px] text-bad">{{ wrong!.says }}</p>
      </div>
    </div>
  </div>
</template>
