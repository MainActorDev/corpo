<script setup lang="ts">
import type { AgentId } from '../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { agents, hm, oldProject, projectName, stats, team, today, usage } from '../state'
import Head from './Head.vue'
import RoleMark from './RoleMark.vue'
import { shadeOf } from './looks'
import Segments from './Segments.vue'

/** Agent time and AI plan over time, by agent or by project. One graphic, one number. */
const what = ref<'time' | 'plan'>('time')
const span = ref<'week' | 'month'>('week')
const by = ref<'agent' | 'project'>('agent')
const picked = defineModel<string>('agent', { default: 'all' })
/** You and the server use no agent time, so those filters show everyone here. */
const only = computed(() => team.includes(picked.value) ? picked.value : 'all')

const sum = (m: Record<AgentId, number>) => Object.values(m).reduce((a, b) => a + b, 0)
const perMinute = computed(() => stats.value.plan / Math.max(1, stats.value.seconds / 60))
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
  return list.reduce((s, b) => s + b.total, 0)
})
const show = (n: number) => what.value === 'plan' ? `${Math.round(n)}%` : hm(Math.round(n * 60))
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
    <div class="flex min-h-10 flex-wrap items-center justify-between border-b px-2.5">
      <Segments v-model="what" label="Show" :options="[['time', 'Agent time'], ['plan', 'AI plan']]" />
      <Segments v-model="span" label="Period" :options="[['week', 'Week'], ['month', '4 weeks']]" />
    </div>
    <div class="px-4 pt-3 pb-4">
      <p class="data font-medium text-[26px]! leading-8! tracking-tight!" data-usage-total>{{ show(total) }}</p>
      <p class="text-[13px] text-muted-foreground">{{ what === 'plan' ? 'of the AI plan used this week' : 'of agent time this week' }}</p>
      <div class="mt-4 flex h-32 items-end gap-1.5 border-b" role="img" :aria-label="bars.map(b => `${b.label} ${show(b.total)}`).join(', ')" data-name="Chart">
        <div v-for="(b, i) in bars" :key="i" class="flex h-full flex-1 flex-col justify-end gap-1">
          <span v-if="b.total" class="data text-center text-muted-foreground">{{ Math.round(b.total) }}{{ what === 'plan' ? '%' : 'm' }}</span>
          <span class="flex flex-col-reverse gap-px" :style="{ height: b.total ? `${b.total / top * 78}%` : '0' }">
            <template v-if="by === 'agent'"><span v-for="p in b.parts" :key="p.id" class="block" :style="{ flex: `${p.n} 0 0`, background: shadeOf(p.id) }" /></template>
            <span v-else :class="['h-full', b.now ? 'bg-foreground' : 'bg-foreground/40']" />
          </span>
        </div>
      </div>
      <div class="mt-1 flex gap-1.5"><span v-for="(b, i) in bars" :key="i" :class="['data flex-1 text-center leading-4!', !b.now && 'text-muted-foreground']">{{ b.label }}</span></div>
    </div>
    <Head :title="by === 'agent' ? 'By agent' : 'By project'" as="h3" class="border-t"><Button size="sm" variant="ghost" class="-mr-2 font-normal text-muted-foreground" @click="by = by === 'agent' ? 'project' : 'agent'">{{ by === 'agent' ? 'Show projects' : 'Show agents' }}</Button></Head>
    <ul class="divide-y divide-border/60 border-y">
      <li v-for="r in list" :key="r.id" class="flex min-h-9 items-center gap-2.5 px-4 text-[13px]">
        <RoleMark v-if="by === 'agent'" :agent="r.id" class="size-4.5" /><span class="w-30 truncate">{{ r.name }}</span>
        <span class="flex-1"><span class="block h-2" :style="{ width: `${r.n / most * 100}%`, background: by === 'agent' ? shadeOf(r.id) : 'hsl(var(--foreground) / .5)' }" /></span><span class="data w-15 shrink-0 text-right">{{ show(r.n) }}</span>
      </li>
    </ul>
  </section>
</template>
