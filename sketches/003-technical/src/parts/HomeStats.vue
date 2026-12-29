<script setup lang="ts">
import { computed } from 'vue'
import { agents, hm, settings, stats, today } from '../state'
import RoleMark from './RoleMark.vue'

/** The four numbers of the week. Each one has its own small picture, drawn from the same store as the tables below. */
const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const mostDone = computed(() => Math.max(...stats.value.days, 1))
const mostTime = computed(() => Math.max(...stats.value.byAgent.map(a => a.seconds), 1))
const cell = 'flex flex-col px-4 pt-3 pb-3 max-lg:[&:nth-child(n+3)]:border-t max-lg:even:border-l lg:border-l lg:first:border-l-0'
const big = 'data font-medium text-[26px]! leading-8! tracking-tight!'
const label = 'text-[13px] text-muted-foreground'
</script>

<template>
  <section aria-label="Key numbers" class="grid grid-cols-2 border-b lg:grid-cols-4" data-stats>
    <div :class="cell" data-stat="done">
      <h2 :class="label">Tasks done this week</h2>
      <div class="mt-1 flex flex-1 items-end justify-between gap-4">
        <div class="shrink-0"><p :class="big">{{ stats.done }}</p><p class="data text-muted-foreground">{{ stats.lastWeek }} last week</p></div>
        <div class="flex h-12 w-36 items-end gap-1 max-md:hidden" role="img" :aria-label="dayNames.map((d, i) => `${d} ${stats.days[i]}`).join(', ')">
          <span v-for="(n, i) in stats.days" :key="i" class="flex flex-1 flex-col items-center gap-1"><span class="flex h-7 w-full items-end"><span :class="['w-full', !n ? 'bg-border' : i === today ? 'bg-foreground' : 'bg-foreground/40']" :style="{ height: n ? `${n / mostDone * 100}%` : '1px' }" /></span><span :class="['data leading-4!', i !== today && 'text-muted-foreground']">{{ dayNames[i]![0] }}</span></span>
        </div>
      </div>
    </div>
    <div :class="cell" data-stat="progress">
      <h2 :class="label">Landing page progress</h2>
      <div class="mt-1 flex flex-1 items-end justify-between gap-4">
        <div class="shrink-0"><p :class="big">{{ stats.percent }}%</p><p class="data text-muted-foreground">{{ stats.done }} of {{ stats.total }} tasks</p></div>
        <div class="mb-1 flex h-7 w-36 gap-[3px] max-md:hidden" role="img" :aria-label="`${stats.done} of ${stats.total} tasks done`"><span v-for="n in stats.total" :key="n" :class="['flex-1', n <= stats.done ? 'bg-ok' : 'bg-foreground/15']" /></div>
      </div>
    </div>
    <div :class="cell" data-stat="time">
      <h2 :class="label">Agent time this week</h2>
      <div class="mt-1 flex flex-1 items-end justify-between gap-4">
        <div class="shrink-0"><p :class="big">{{ hm(stats.seconds) }}</p><p class="data text-muted-foreground">{{ stats.byAgent.length }} agents</p></div>
        <div class="flex items-end gap-2 max-md:hidden" role="img" :aria-label="stats.byAgent.map(a => `${agents[a.id].name} ${hm(a.seconds)}`).join(', ')"><span v-for="a in stats.byAgent" :key="a.id" class="flex flex-col items-center gap-1" :title="`${agents[a.id].name}, ${hm(a.seconds)}`"><span class="flex h-7 w-4.5 items-end"><span class="w-full bg-foreground/40" :style="{ height: `${Math.max(a.seconds / mostTime * 100, 4)}%` }" /></span><RoleMark :agent="a.id" class="size-4.5" /></span></div>
      </div>
    </div>
    <div :class="cell" data-stat="plan">
      <h2 :class="label">AI plan used</h2>
      <div class="mt-1 flex flex-1 items-end justify-between gap-4">
        <div class="shrink-0"><p :class="big">{{ stats.plan }}%</p><p class="data text-muted-foreground">resets Monday</p></div>
        <div class="w-36 max-md:hidden"><div class="relative h-2 bg-foreground/15" role="img" :aria-label="`${stats.plan}% used, agents pause at ${settings.planStop}%`"><div class="h-full bg-foreground" :style="{ width: `${stats.plan}%` }" /><span class="absolute -top-1 h-4 w-0.5 bg-ask" :style="{ left: `${settings.planStop}%` }" /></div><p class="data mt-2 text-right text-muted-foreground">pauses at {{ settings.planStop }}%</p></div>
      </div>
    </div>
  </section>
</template>
