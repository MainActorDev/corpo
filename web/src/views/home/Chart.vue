<script setup lang="ts">
import type { HomeCost } from '../../../../server/src/api-types.ts'
import { useElementSize } from '@vueuse/core'
import { computed, ref } from 'vue'
import { costWord, dayName, money } from './words'

/** What each day cost, as bars. One stop for the Tab key, and the arrow keys go from day to day. Today is the last day of the answer. */
const props = defineProps<{ days: (HomeCost & { day: string })[], height: number }>()
const box = ref<HTMLElement | null>(null)
const { width } = useElementSize(box)
const LEFT = 40
const TOP = 10
const FOOT = 36
const plot = computed(() => props.height - TOP - FOOT)
/** The next round amount, so that the lines stand at 1, 2 or 5. Never less than a cent, because the scale has no smaller word. */
const step = computed(() => {
  const most = Math.max(10_000, Math.max(...props.days.map(d => d.micros)) / 3)
  const ten = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 5, 10].map(n => n * ten).find(n => n >= most)!
})
const top = computed(() => Math.max(step.value, Math.ceil(Math.max(...props.days.map(d => d.micros)) / step.value) * step.value))
const ticks = computed(() => Array.from({ length: Math.round(top.value / step.value) + 1 }, (_, i) => i * step.value))
const y = (n: number) => TOP + plot.value * (1 - n / top.value)
const slot = computed(() => Math.max(0, width.value - LEFT) / props.days.length)
const bar = computed(() => Math.min(40, slot.value * 0.64))
const x = (i: number) => LEFT + slot.value * i
const last = computed(() => props.days.length - 1)
/** The name of the month stands below the first day, and where a new month begins when there is room before "today". */
const below = (i: number) => i === last.value ? 'today' : i === 0 || props.days[i]!.day.endsWith('-01') && (last.value - i) * slot.value > 44 ? dayName(props.days[i]!.day).split(' ')[2]! : ''

const at = ref<number | null>(null)
const stop = ref(props.days.length - 1)
const says = (d: HomeCost & { day: string }) => `${dayName(d.day)}: ${costWord(d)}`
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { at.value = null; return }
  const to = { ArrowLeft: stop.value - 1, ArrowRight: stop.value + 1, Home: 0, End: last.value }[e.key]
  if (to === undefined) return
  e.preventDefault()
  stop.value = Math.max(0, Math.min(last.value, to))
  box.value?.querySelector<SVGElement>(`[data-day="${props.days[stop.value]!.day}"]`)?.focus()
}
const tip = computed(() => at.value === null ? null : { d: props.days[at.value]!, left: Math.max(64, Math.min(width.value - 64, x(at.value) + slot.value / 2)), top: y(props.days[at.value]!.micros) })
</script>

<template>
  <div ref="box" class="relative" :style="{ height: `${height}px` }" role="group" aria-label="Spent on each of the last 14 days. The arrow keys go from day to day." data-chart @keydown="onKey" @pointerleave="at = null">
    <svg v-if="width" :width="width" :height="height" class="block">
      <g v-for="t in ticks" :key="t"><line :x1="LEFT" :x2="width" :y1="Math.round(y(t)) + 0.5" :y2="Math.round(y(t)) + 0.5" :class="t ? 'stroke-border' : 'stroke-foreground/40'" /><text :x="LEFT - 8" :y="y(t) + 4" text-anchor="end" class="data fill-muted-foreground" :data-n="`scale.${t}`">{{ t ? money(t).replace(/\.00$/, '') : '$0' }}</text></g>
      <g v-for="(d, i) in days" :key="d.day" role="img" :aria-label="says(d)" :tabindex="stop === i ? 0 : -1" class="group/day outline-none" :data-day="d.day" @focus="at = stop = i" @blur="at = null" @pointerenter="at = i" @click="at = stop = i">
        <rect :x="x(i)" :y="0" :width="slot" :height="height" fill="transparent" />
        <rect :x="x(i) + 1" :y="1" :width="Math.max(0, slot - 2)" :height="height - 2" rx="3" fill="none" stroke-width="2" class="stroke-transparent group-focus-visible/day:stroke-ring" />
        <rect :x="x(i) + (slot - bar) / 2" :y="y(d.micros - d.heldMicros)" :width="bar" :height="Math.max(d.micros ? 1 : 0, y(0) - y(d.micros - d.heldMicros))" :class="at === i ? 'fill-foreground' : i === last ? 'fill-foreground/85' : 'fill-foreground/45'" />
        <rect v-if="d.heldMicros" :x="x(i) + (slot - bar) / 2 + 0.5" :y="y(d.micros) + 0.5" :width="bar - 1" :height="Math.max(0, y(d.micros - d.heldMicros) - y(d.micros) - 1)" fill="none" stroke-dasharray="3 2" class="stroke-foreground/70" />
        <text :x="x(i) + slot / 2" :y="height - 20" text-anchor="middle" :class="['data', i === last ? 'fill-foreground' : 'fill-muted-foreground']" data-date>{{ Number(d.day.slice(8)) }}</text>
        <text :x="i === last ? x(i) + slot : x(i) + slot / 2" :y="height - 5" :text-anchor="i === last ? 'end' : 'middle'" class="data fill-muted-foreground">{{ below(i) }}</text>
      </g>
    </svg>
    <div v-if="tip" class="-translate-x-1/2 -translate-y-full pointer-events-none absolute z-10 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs shadow-md" :style="{ left: `${tip.left}px`, top: `${Math.max(26, tip.top - 4)}px` }" data-tip><span class="text-muted-foreground">{{ dayName(tip.d.day) }}</span> <span class="font-medium tabular-nums" data-tip-value>{{ costWord(tip.d) }}</span></div>
  </div>
</template>
