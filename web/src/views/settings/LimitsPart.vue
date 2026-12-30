<script setup lang="ts">
import type { LimitsAnswer, LimitValues, SpendAnswer } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { dollars } from '../../state/format'
import { useAnswer } from '../../state/live'
import { amount } from '../../state/models'
import { useSaved } from '../../state/saved'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Stepper from '../../parts/Stepper.vue'
import LimitField from './LimitField.vue'
import Page from './Page.vue'

const answer = useAnswer<LimitsAnswer>('/api/limits')
const spend = useAnswer<SpendAnswer>('/api/spend')
const l = computed(() => answer.data?.limits)
const bounds = computed(() => answer.data!.bounds)
const today = computed(() => answer.data?.today)
const held = computed(() => spend.data?.days.at(-1)?.reservedMicros ?? 0)
const usd = (n: number) => `$${dollars(n)}`
const MIN = 60_000
const saved = <K extends keyof LimitValues>(field: K, none: LimitValues[K]) =>
  useSaved<LimitValues[K]>(`limit:${field}`, () => answer.data, () => l.value?.[field] ?? none, v => ['/api/limits', { limits: { [field]: v } }], ['/api/limits', '/api/spend'])
const time = saved('taskMs', MIN)
const atOnce = saved('atOnce', 1)
const zone = saved('timeZone', 'UTC')
const zones = computed(() => [...new Set(['UTC', zone.value.value, ...Intl.supportedValuesOf('timeZone')])].sort())
const extra = computed(() => today.value && l.value && today.value.limitMicros > l.value.dayMicros ? today.value.limitMicros - l.value.dayMicros : 0)
const part = (n: number) => `${Math.min(100, n / Math.max(1, today.value!.limitMicros) * 100)}%`
</script>

<template>
  <Page title="Limits" note="Work stops at a limit and asks you." :facts="today && [['Used today', amount(today.spentMicros, today.measured, usd)], ['Limit', usd(today.limitMicros)]]">
    <Loading v-if="!answer.data" :problem="answer.problem" @retry="answer.reload" />
    <template v-else>
      <section class="border-b px-4 pt-3 pb-3" data-name="Today">
        <div class="flex h-4 bg-foreground/10" aria-hidden="true"><span class="h-full bg-foreground/60" :style="{ width: part(today!.spentMicros) }" /></div>
        <p v-if="today!.measured === 'none'" class="mt-2 text-[13px] text-muted-foreground" data-not-measured>The cost is not measured, because your models have no price for each call. So the money limits cannot stop them. The time and token limits still do.</p>
        <p v-else class="mt-2 text-[13px] text-muted-foreground"><span class="data text-foreground">{{ amount(today!.spentMicros, today!.measured, usd) }}</span> of <span class="data text-foreground">{{ usd(today!.limitMicros) }}</span> used today<template v-if="held">, with <span class="data text-foreground">{{ usd(held) }}</span> held for calls whose cost is not known</template>.<template v-if="extra"> You added <span class="data text-foreground">{{ usd(extra) }}</span> for today.</template><template v-if="today!.measured === 'some'"> Calls with a model without a price are not in it.</template></p>
      </section>
      <section data-name="One task"><Head title="One task" as="h3" note="A change counts only for new tasks" />
        <div class="divide-y divide-border/60 border-y">
          <div><SettingRow name="Time" note="Only the time that an agent works"><Stepper :model-value="time.value.value / MIN" label="Time for one task" :min="bounds.taskMs.min / MIN" :max="bounds.taskMs.max / MIN" @update:model-value="n => time.set(Math.round(n * MIN))" /></SettingRow><Failed :problem="time.problem.value" what="Not saved." class="px-4 pb-2" @again="time.again()" /></div>
          <LimitField field="taskTokens" name="Tokens" note="Everything the model reads and writes" :value="l!.taskTokens" :bounds="bounds.taskTokens" />
          <LimitField field="taskMicros" name="Money for one task" :value="l!.taskMicros" :bounds="bounds.taskMicros" />
        </div>
      </section>
      <section data-name="Everything together"><Head title="Everything together" as="h3" note="A change counts at once" />
        <div class="divide-y divide-border/60 border-y">
          <LimitField field="dayMicros" name="Money for one day" note="Then nothing new starts until midnight, or until you allow more" :value="l!.dayMicros" :bounds="bounds.dayMicros" />
          <div><SettingRow name="Agents at once" note="The others wait their turn. Work that runs goes on"><Stepper :model-value="atOnce.value.value" label="Agents working at once" :step="1" :min="bounds.atOnce.min" :max="bounds.atOnce.max" unit="" @update:model-value="n => atOnce.set(n)" /></SettingRow><Failed :problem="atOnce.problem.value" what="Not saved." class="px-4 pb-2" @again="atOnce.again()" /></div>
          <div><SettingRow name="Time zone" note="A day starts at midnight there"><select :value="zone.value.value" aria-label="Time zone" class="h-8 w-56 max-w-full rounded-md border border-input bg-background px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:h-11 max-md:text-base dark:bg-input/30" @change="e => zone.set((e.target as HTMLSelectElement).value)"><option v-for="z in zones" :key="z" class="bg-popover">{{ z }}</option></select></SettingRow><Failed :problem="zone.problem.value" what="Not saved." class="px-4 pb-2" @again="zone.again()" /></div>
        </div>
      </section>
    </template>
  </Page>
</template>
