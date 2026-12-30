<script setup lang="ts">
import type { LimitsAnswer, Measured, ModelsAnswer, SpendAnswer, SpendSum } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { dayName, dollars, grouped } from '../../state/format'
import { useAnswer } from '../../state/live'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import RoleMark from '../../parts/RoleMark.vue'
import SettingRow from '../../parts/SettingRow.vue'
import { amount } from '../../state/models'
import Page from './Page.vue'
import ProvidersSection from './ProvidersSection.vue'

const models = useAnswer<ModelsAnswer>('/api/models')
const spend = useAnswer<SpendAnswer>('/api/spend')
const limits = useAnswer<LimitsAnswer>('/api/limits')
const ready = computed(() => models.data && spend.data && limits.data ? { models: models.data, spend: spend.data, limits: limits.data } : null)
const problem = computed(() => models.problem ?? spend.problem ?? limits.problem)
function reload() { for (const a of [models, spend, limits]) if (!a.data) a.reload() }

const usd = (micros: number) => `$${dollars(micros)}`
/** Money, or that there is none to show. */
const cost = (micros: number, measured: Measured) => amount(micros, measured, usd)
const days = computed(() => ready.value?.spend.days ?? [])
const web = computed(() => ready.value?.spend.webSearch)
const today = computed(() => days.value.at(-1))
const busy = computed(() => days.value.filter(d => d.calls).reverse())
const all = (d: SpendSum) => d.settledMicros + d.reservedMicros
const top = computed(() => Math.max(1, ...days.value.map(all)))
const total = computed(() => days.value.reduce((n, d) => ({ settled: n.settled + d.settledMicros, reserved: n.reserved + d.reservedMicros }), { settled: 0, reserved: 0 }))
const modelOf = (choice: string | null) => ready.value!.models.models.find(m => m.id === (choice ?? ready.value!.models.defaultModel))?.model ?? ''
/** All days together. */
const measured = computed<Measured>(() => {
  const kinds = new Set(days.value.filter(d => d.calls).map(d => d.measured))
  return kinds.size > 1 ? 'some' : [...kinds][0] ?? today.value!.measured
})
/** Every agent, also those that have not worked yet. */
const agents = computed(() => {
  if (!ready.value) return []
  const used = ready.value.spend.agents
  const none = { calls: 0, measured: (ready.value.limits.today.measured === 'none' ? 'none' : 'all') as Measured, settledMicros: 0, reservedMicros: 0, tokensIn: 0, tokensCached: 0, tokensOut: 0 }
  return [...used, ...ready.value.models.uses.map(({ agent, choice }) => ({ agent: { ...agent, model: modelOf(choice) }, ...none })).filter(a => !used.some(u => u.agent.id === a.agent.id))]
})
const part = (micros: number) => `${Math.min(100, micros / Math.max(1, ready.value!.limits.today.limitMicros) * 100)}%`
const facts = computed(() => ready.value ? [['Spent today', cost(today.value!.settledMicros, today.value!.measured)], ['Day limit', usd(ready.value.limits.today.limitMicros)], ['30 days', cost(total.value.settled, measured.value)]] as const : undefined)
</script>

<template>
  <Page title="AI models" note="Agents think with these. Keys stay on your server." :facts="facts && [...facts]">
    <Loading v-if="!ready" :problem="problem" @retry="reload" />
    <template v-else>
      <ProvidersSection :answer="ready.models" />

      <section data-name="Today">
        <Head title="Today" as="h3" :note="`A day starts at midnight in ${ready.spend.timeZone}`"><Button size="sm" variant="ghost" class="text-muted-foreground" as-child><RouterLink to="/settings/limits">Change the limit</RouterLink></Button></Head>
        <div class="border-y px-4 pt-3 pb-3">
          <div class="flex h-4 bg-foreground/10" aria-hidden="true"><div class="h-full bg-foreground/60" :style="{ width: part(today!.settledMicros) }" /><div class="h-full bg-ask/60" :style="{ width: part(today!.reservedMicros) }" /></div>
          <div class="data mt-2 flex flex-wrap justify-between gap-x-5 text-muted-foreground"><span data-today="spent">{{ today!.measured === 'none' ? 'Spent: not measured' : `${cost(today!.settledMicros, today!.measured)} spent` }}</span><span v-if="today!.reservedMicros" class="flex items-center gap-1.5" data-today="held"><span class="size-2.5 bg-ask/60" />{{ usd(today!.reservedMicros) }} held</span><span data-today="limit">limit {{ usd(ready.limits.today.limitMicros) }}</span></div>
        </div>
      </section>

      <section data-name="Last 30 days">
        <Head title="Last 30 days" as="h3" note="Held: for calls whose cost is not known" />
        <div class="border-t px-4 pt-3 pb-2" role="img" :aria-label="`Spent on each of the last 30 days, ${measured === 'none' ? 'not measured' : `at most ${usd(top)} on one day`}`">
          <div class="flex h-20 items-end gap-1 border-b"><span v-for="d in days" :key="d.day" class="flex h-full flex-1 flex-col justify-end" :title="`${dayName(d.day)}: ${cost(all(d), d.measured)}`"><span class="block bg-ask/60" :style="{ height: `${d.reservedMicros / top * 100}%` }" /><span class="block bg-foreground/60" :style="{ height: `${d.settledMicros / top * 100}%` }" /></span></div>
          <div class="data flex justify-between text-muted-foreground"><span>{{ dayName(days[0]!.day) }}</span><span>today</span></div>
        </div>
        <table v-if="busy.length" class="rows border-b" data-days>
          <thead><tr><th>Day</th><th class="num max-sm:hidden">Calls</th><th class="num max-lg:hidden">Tokens in</th><th class="num max-lg:hidden">From the cache</th><th class="num max-lg:hidden">Out</th><th class="num">Spent</th><th class="num">Held</th></tr></thead>
          <tbody><tr v-for="d in busy" :key="d.day" :data-day="d.day"><td class="w-1/3">{{ dayName(d.day) }}</td><td class="num data max-sm:hidden">{{ d.calls }}</td><td class="num data max-lg:hidden">{{ grouped(d.tokensIn) }}</td><td class="num data text-muted-foreground max-lg:hidden">{{ grouped(d.tokensCached) }}</td><td class="num data max-lg:hidden">{{ grouped(d.tokensOut) }}</td><td class="num data" data-spent>{{ cost(d.settledMicros, d.measured) }}</td><td class="num data text-muted-foreground" data-held>{{ cost(d.reservedMicros, d.measured) }}</td></tr></tbody>
        </table>
        <p v-else class="border-b px-4 pb-3 text-[13px] text-muted-foreground" data-no-spend>No model was called yet.</p>
      </section>

      <section data-name="Spent by agent">
        <Head title="Spent by agent" as="h3" note="The same 30 days" />
        <table class="rows border-b">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Model</th><th class="num max-sm:hidden">Calls</th><th class="num max-lg:hidden">Tokens in</th><th class="num max-lg:hidden">Out</th><th class="num">Spent</th><th class="num">Held</th></tr></thead>
          <tbody><tr v-for="a in agents" :key="a.agent.id" :data-agent-spend="a.agent.name"><td class="w-1/3"><span class="flex items-center gap-2.5"><RoleMark :name="a.agent.name" class="size-4.5" />{{ a.agent.name }}</span></td><td class="data text-muted-foreground max-md:hidden">{{ a.agent.model }}</td><td class="num data max-sm:hidden">{{ a.calls }}</td><td class="num data max-lg:hidden">{{ grouped(a.tokensIn) }}</td><td class="num data max-lg:hidden">{{ grouped(a.tokensOut) }}</td><td class="num data" data-spent>{{ cost(a.settledMicros, a.measured) }}</td><td class="num data text-muted-foreground" data-held>{{ cost(a.reservedMicros, a.measured) }}</td></tr></tbody>
        </table>
      </section>

      <section class="border-b" data-name="Web search"><Head title="Web search this month" as="h3" /><div class="border-t"><SettingRow name="Searches" :value="String(web!.searches)" :note="`${web!.pages} ${web!.pages === 1 ? 'page' : 'pages'} read`"><Button size="sm" variant="ghost" class="text-muted-foreground" as-child><RouterLink to="/plugins/web-search">Open Web search</RouterLink></Button></SettingRow><SettingRow v-if="web!.service === 'tavily' || web!.credits" class="border-t border-border/60" name="Credits at Tavily" :value="String(web!.credits)" note="Not part of the dollars above" /></div></section>
    </template>
  </Page>
</template>
