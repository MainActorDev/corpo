<script setup lang="ts">
import type { AgentId } from '../state'
import { computed, ref } from 'vue'
import { agents, oldProject, projectName, stats, team, today, usage } from '../state'
import AgentPortrait from './AgentPortrait.vue'
import { colourOf } from './looks'
import Segments from './Segments.vue'

/** Agent time and AI plan over time, by agent or by project. One graphic, one number. */
const what = ref<'time' | 'plan'>('time')
const span = ref<'week' | 'month'>('week')
const by = ref<'agent' | 'project'>('agent')
const only = defineModel<string>('agent', { default: 'all' })

const sum = (m: Record<AgentId, number>) => Object.values(m).reduce((a, b) => a + b, 0)
const perMinute = computed(() => stats.value.plan / Math.max(1, stats.value.minutes))
/** Bars: one for each day this week, or one for each week. Values are minutes, or percent of the weekly AI plan. */
const bars = computed(() => {
  const rows = span.value === 'week'
    ? usage.value.days.map((m, i) => ({ label: 'MTWTFSS'[i]!, now: i === today, minutes: m, rate: perMinute.value }))
    : usage.value.weeks.map((w, i) => ({ label: ['3 weeks ago', '2 weeks ago', 'Last week', 'This week'][i]!, now: i === 3, minutes: w.minutes, rate: w.plan / Math.max(1, sum(w.minutes)) }))
  return rows.map(r => ({ ...r, parts: team.map(a => ({ id: a, n: (r.minutes[a] ?? 0) * (what.value === 'plan' ? r.rate : 1) })).filter(p => p.n && (only.value === 'all' || p.id === only.value)) }))
    .map(r => ({ ...r, total: r.parts.reduce((s, p) => s + p.n, 0) }))
})
const top = computed(() => Math.max(...bars.value.map(b => b.total), 1))
const total = computed(() => {
  const list = span.value === 'week' ? bars.value : bars.value.slice(-1)
  return Math.round(list.reduce((s, b) => s + b.total, 0))
})
const show = (n: number) => what.value === 'plan' ? `${Math.round(n)}%` : n >= 60 ? `${Math.floor(n / 60)} h ${Math.round(n % 60)} min` : `${Math.round(n)} min`
const people = computed(() => {
  const rows = team.map(a => ({ id: a, n: bars.value.reduce((s, b) => s + (b.parts.find(p => p.id === a)?.n ?? 0), 0) }))
  return rows.filter(r => only.value === 'all' || r.id === only.value).sort((a, b) => b.n - a.n)
})
/** This week is all landing page. The weeks before were the setup guide. */
const places = computed(() => {
  const now = bars.value.filter((b, i) => span.value === 'week' || i === 3).reduce((s, b) => s + b.total, 0)
  const old = span.value === 'month' ? bars.value.slice(0, 3).reduce((s, b) => s + b.total, 0) : 0
  return [{ id: 'landing', name: projectName('landing'), n: now }, ...(old ? [{ id: 'old', name: `${oldProject}, finished`, n: old }] : []), { id: 'docs', name: projectName('docs'), n: 0 }, { id: 'pricing', name: projectName('pricing'), n: 0 }].sort((a, b) => b.n - a.n)
})
const list = computed(() => by.value === 'agent' ? people.value.map(p => ({ ...p, name: agents[p.id]!.name })) : places.value)
const most = computed(() => Math.max(...list.value.map(r => r.n), 1))
</script>

<template>
  <section aria-label="Usage" data-name="Usage" data-usage>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <Segments v-model="what" small label="Show" :options="[['time', 'Agent time'], ['plan', 'AI plan']]" />
      <Segments v-model="span" small label="Period" :options="[['week', 'This week'], ['month', '4 weeks']]" />
    </div>
    <p class="mt-6 font-semibold text-5xl tabular-nums leading-none tracking-tight" data-usage-total>{{ show(total) }}</p>
    <p class="mt-2 text-muted-foreground text-sm">{{ what === 'plan' ? 'of the AI plan used this week' : 'of agent time this week' }}</p>

    <div class="mt-6 flex h-44 items-end gap-2" role="img" :aria-label="bars.map(b => `${b.label} ${show(b.total)}`).join(', ')" data-name="Chart">
      <div v-for="(b, i) in bars" :key="i" class="flex h-full flex-1 flex-col justify-end gap-2">
        <span v-if="b.total" class="text-center text-muted-foreground text-xs tabular-nums">{{ Math.round(b.total) }}{{ what === 'plan' ? '%' : '' }}</span>
        <span class="flex flex-col-reverse gap-px overflow-hidden rounded-md" :style="{ height: b.total ? `${b.total / top * 72}%` : '3px' }">
          <span v-if="!b.total" class="h-full bg-border" />
          <template v-else-if="by === 'agent'"><span v-for="p in b.parts" :key="p.id" class="block" :style="{ flex: `${p.n} 0 0`, background: colourOf(p.id) }" /></template>
          <span v-else :class="['h-full', b.now ? 'bg-foreground' : 'bg-foreground/35']" />
        </span>
        <span :class="['text-center text-xs leading-tight', b.now ? 'font-semibold' : 'text-muted-foreground']">{{ b.label }}</span>
      </div>
    </div>

    <div class="mt-8 flex items-center justify-between"><h3 class="font-semibold">{{ by === 'agent' ? 'By agent' : 'By project' }}</h3><button type="button" class="tap rounded-md px-2 py-1 text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="by = by === 'agent' ? 'project' : 'agent'">{{ by === 'agent' ? 'Show projects' : 'Show agents' }}</button></div>
    <ul class="mt-3 space-y-3">
      <li v-for="r in list" :key="r.id" class="flex items-center gap-3 text-sm">
        <AgentPortrait v-if="by === 'agent'" :agent="r.id" class="size-8" />
        <span class="flex-1"><span class="flex justify-between gap-3"><span class="truncate">{{ r.name }}</span><span class="shrink-0 text-muted-foreground tabular-nums">{{ show(r.n) }}</span></span><span class="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span class="block h-full rounded-full" :style="{ width: `${r.n / most * 100}%`, background: by === 'agent' ? colourOf(r.id) : 'hsl(var(--foreground))' }" /></span></span>
      </li>
    </ul>
  </section>
</template>
