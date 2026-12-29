<script setup lang="ts">
import { computed } from 'vue'
import { agents, stats, today } from '../state'
import AgentPortrait from './AgentPortrait.vue'

const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const mostDone = computed(() => Math.max(...stats.value.days, 1))
const mostTime = computed(() => Math.max(...stats.value.byAgent.map(a => a.minutes), 1))
/** Part of a circle, from the top, clockwise. */
function arc(part: number) {
  const a = Math.min(part, 0.9999) * 2 * Math.PI
  return `M32 6A26 26 0 ${part > 0.5 ? 1 : 0} 1 ${(32 + 26 * Math.sin(a)).toFixed(2)} ${(32 - 26 * Math.cos(a)).toFixed(2)}`
}
const cell = 'flex min-w-0 flex-col py-5 max-lg:odd:pr-4 max-lg:even:border-l max-lg:even:pl-4 max-lg:[&:nth-child(n+3)]:border-t lg:border-l lg:px-6 lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0'
const big = 'font-semibold text-4xl tabular-nums leading-none tracking-tight'
</script>

<template>
  <section aria-label="Key numbers" class="grid grid-cols-2 border-b lg:grid-cols-4" data-stats>
    <div :class="cell" data-stat="done">
      <h2 class="font-medium text-sm">Tasks done this week</h2>
      <p :class="[big, 'mt-3']">{{ stats.done }}</p>
      <p class="mt-1.5 text-muted-foreground text-xs">{{ stats.lastWeek }} last week</p>
      <div class="mt-auto flex items-end gap-1.5 pt-4" role="img" :aria-label="dayNames.map((d, i) => `${d} ${stats.days[i]}`).join(', ')">
        <span v-for="(n, i) in stats.days" :key="i" class="flex flex-1 flex-col items-center gap-1.5">
          <span class="flex h-10 w-full items-end"><span :class="['w-full rounded-sm transition-[height] duration-500', !n ? 'bg-border' : i === today ? 'bg-foreground' : 'bg-foreground/35']" :style="{ height: n ? `${n / mostDone * 100}%` : '2px' }" /></span>
          <span :class="['text-xs leading-none', i === today ? 'font-semibold' : 'text-muted-foreground']">{{ dayNames[i]![0] }}</span>
        </span>
      </div>
    </div>

    <div :class="cell" data-stat="progress">
      <h2 class="font-medium text-sm">Landing page progress</h2>
      <p :class="[big, 'mt-3']">{{ stats.percent }}<span class="text-xl">%</span></p>
      <p class="mt-1.5 text-muted-foreground text-xs">{{ stats.done }} of {{ stats.total }} tasks</p>
      <svg viewBox="0 0 64 64" class="mt-auto size-[4.75rem] pt-2" aria-hidden="true" fill="none" stroke-width="9">
        <circle cx="32" cy="32" r="26" class="stroke-border" /><path v-if="stats.done" :d="arc(stats.done / stats.total)" class="stroke-green-600 dark:stroke-green-400" />
      </svg>
    </div>

    <div :class="cell" data-stat="time">
      <h2 class="font-medium text-sm">Agent time this week</h2>
      <p :class="[big, 'mt-3']">{{ Math.floor(stats.minutes / 60) }}<span class="text-xl"> h </span>{{ stats.minutes % 60 }}<span class="text-xl"> min</span></p>
      <p class="mt-1.5 text-muted-foreground text-xs">By agent</p>
      <div class="mt-auto flex items-end gap-2 pt-4" role="img" :aria-label="stats.byAgent.map(a => `${agents[a.id].name} ${a.minutes} min`).join(', ')">
        <span v-for="a in stats.byAgent" :key="a.id" class="flex flex-1 flex-col items-center gap-1">
          <span class="flex h-10 w-3 items-end"><span class="w-full rounded-sm bg-foreground/50 transition-[height] duration-500" :style="{ height: `${Math.max(a.minutes / mostTime * 100, 5)}%` }" /></span>
          <AgentPortrait :agent="a.id" class="size-6" />
        </span>
      </div>
    </div>

    <div :class="cell" data-stat="plan">
      <h2 class="font-medium text-sm">AI plan used</h2>
      <p :class="[big, 'mt-3']">{{ stats.plan }}<span class="text-xl">%</span></p>
      <p class="mt-1.5 text-muted-foreground text-xs">Resets Monday</p>
      <div class="mt-auto pt-4 pb-1">
        <div class="h-3 overflow-hidden rounded-full bg-border" role="img" :aria-label="`${stats.plan}% used`"><div class="h-full rounded-full bg-foreground" :style="{ width: `${stats.plan}%` }" /></div>
        <div class="mt-2 flex justify-between text-muted-foreground text-xs"><span>Used</span><span>{{ 100 - stats.plan }}% left</span></div>
      </div>
    </div>
  </section>
</template>
