<script setup lang="ts">
import type { AgentLine, AgentsAnswer } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { atLeast } from '../../size'
import { placeOf } from '../../state/agents'
import { now } from '../../state/clock'
import { span } from '../../state/format'
import RoleMark from '../RoleMark.vue'

/** When each agent worked today. A bar starts and ends with its run, on one clock for everybody. */
const props = defineProps<{ answer: AgentsAnswer }>()
const wide = atLeast(1024)
const HOUR = 3_600_000
const HALF = HOUR / 2
const day = computed(() => props.answer.day)
const at = computed(() => Math.max(day.value.now, now.value))
/** Counted from midnight of the owner, because an hour does not start at the same moment in every time zone. */
const from = computed(() => day.value.start + Math.floor((props.answer.runsToday[0]!.startedAt - day.value.start) / HOUR) * HOUR)
const to = computed(() => Math.max(from.value + 3 * HOUR, day.value.start + Math.ceil((at.value - day.value.start) / HALF) * HALF))
const part = (t: number) => (t - from.value) / (to.value - from.value)
const pct = (n: number) => `${n * 100}%`

const clock = computed(() => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: day.value.timeZone }))
/** At most seven names of hours fit on a laptop, and half of them on a phone. */
const ticks = computed(() => {
  const step = [HALF, HOUR, 2 * HOUR, 4 * HOUR].find(s => (to.value - from.value) / s <= (wide.value ? 7 : 4)) ?? 6 * HOUR
  return Array.from({ length: Math.floor((to.value - from.value) / step) + 1 }, (_, i) => from.value + i * step)
})

interface Bar { id: string, title: string, to: string, tint: string, left: number, right: number, says: string, name: Record<string, string> | null }
/** A name needs this much of the lane. */
const ROOM = 0.2
/** The smallest bar, as a part of the lane. It is 8 px wide. */
const least = computed(() => wide.value ? 0.01 : 0.03)
function barsOf(a: AgentLine): Bar[] {
  const bars: Bar[] = []
  for (const r of props.answer.runsToday.filter(x => x.agentId === a.id)) {
    const end = r.endedAt ?? at.value
    const bar: Bar = {
      id: r.runId, title: r.title, to: placeOf(a, r), left: part(r.startedAt), right: part(end), name: null,
      tint: r.state === 'working' ? 'bg-primary' : r.state === 'asked' ? 'bg-ask' : 'bg-foreground/45', says: `${r.title}, ${clock.value.format(r.startedAt)}, ${span(end - r.startedAt)}`,
    }
    const last = bars.at(-1)
    // Short runs in a row would cover each other. They share one bar, which leads to the newest.
    if (last && bar.left < Math.max(last.right, last.left + least.value)) bars.splice(-1, 1, { ...bar, left: last.left, right: Math.max(last.right, bar.right), says: `${last.says}; ${bar.says}` })
    else bars.push(bar)
  }
  // Names stand after a bar, or before it where the day is nearly over, and only where they do not meet the next one.
  let free = 0
  bars.forEach((b, i) => {
    const next = bars[i + 1]
    if (next?.title === b.title) return
    if ((next?.left ?? 1) - b.right >= ROOM) {
      b.name = { left: pct(b.right), paddingLeft: '8px', maxWidth: pct((next?.left ?? 1) - b.right) }
      free = b.right + ROOM
    }
    else if (b.left - free >= ROOM) b.name = { right: pct(1 - b.left), paddingRight: '8px', maxWidth: pct(b.left - free) }
    free = Math.max(free, b.right)
  })
  return bars
}
const lanes = computed(() => props.answer.agents.map(agent => ({ agent, bars: barsOf(agent) })))
</script>

<template>
  <div class="px-4 pb-4" data-name="Runs today">
    <div class="relative ml-44 h-5 max-md:ml-8"><span v-for="(t, i) in ticks" :key="t" :class="['data absolute text-muted-foreground', part(t) > 0.95 ? '-translate-x-full' : i ? '-translate-x-1/2' : '']" :style="{ left: pct(part(t)) }" data-hour>{{ clock.format(t) }}</span></div>
    <ul class="border-t">
      <li v-for="{ agent, bars } in lanes" :key="agent.id" class="flex h-8 items-center border-b border-border/60 text-[13px] max-md:h-11" :data-lane="agent.name">
        <span class="flex w-44 shrink-0 items-center gap-2.5 pr-3 max-md:w-8 max-md:pr-0"><RoleMark :name="agent.name" class="size-4.5" /><span class="truncate max-md:sr-only">{{ agent.name }}</span></span>
        <span class="relative h-full flex-1">
          <span v-for="t in ticks" :key="t" class="absolute inset-y-0 w-px bg-border/60" :style="{ left: pct(part(t)) }" />
          <component :is="wide ? RouterLink : 'span'" v-for="b in bars" :key="b.id" :to="wide ? b.to : undefined" :title="b.says" :aria-label="wide ? `Open ${b.says}` : undefined" class="absolute inset-y-0 flex min-w-2 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring" :style="{ left: pct(b.left), width: pct(b.right - b.left) }" :data-run="b.id"><span :class="['h-3.5 w-full rounded-[2px]', b.tint]" /><span v-if="!wide" class="sr-only">{{ b.says }}</span></component>
          <template v-if="wide"><span v-for="b in bars.filter(x => x.name)" :key="`${b.id}-name`" class="pointer-events-none absolute inset-y-0 flex items-center text-muted-foreground text-xs" :style="b.name!"><span class="max-w-64 truncate">{{ b.title }}</span></span></template>
          <span class="absolute inset-y-0 w-px bg-primary" :style="{ left: pct(Math.min(1, part(at))) }" />
        </span>
      </li>
    </ul>
  </div>
</template>
