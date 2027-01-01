<script setup lang="ts">
import type { DashboardAnswer } from '../missing'
import RoleMark from '@web/parts/RoleMark.vue'
import { now } from '@web/state/clock'
import { useElementSize } from '@vueuse/core'
import { computed, ref } from 'vue'
import Card from '../parts/Card.vue'
import More from '../parts/More.vue'
import { MOST } from '../dashboard'
import { clockOf, costWord, many } from '../words'
import { kinds, lanesOf, type Item, type Kind } from './day'

/** Today from midnight to midnight, one lane for each agent. One stop for the Tab key: left and right go along a lane, up and down to the next one. */
const props = defineProps<{ d: DashboardAnswer }>()
const HOUR = 3_600_000
/** With many lanes everything is lower, and a name gets no row of its own. */
const dense = computed(() => props.d.lanes.list.length > 6)
const shownLanes = computed(() => lanesOf(props.d).slice(0, MOST.lanes))
const ROW = computed(() => dense.value ? 16 : 20)
const LEAST = 8
const box = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const { width } = useElementSize(track)
const day = computed(() => props.d.day)
/** Twice a second is too often for the places of all bars. */
const at = computed(() => Math.max(day.value.now, Math.floor(now.value / 15_000) * 15_000))
const x = (t: number) => Math.max(0, Math.min(1, (t - day.value.start) / (day.value.end - day.value.start))) * width.value
const ticks = computed(() => Array.from({ length: Math.round((day.value.end - day.value.start) / HOUR / 3) + 1 }, (_, i) => day.value.start + i * 3 * HOUR))

interface Bar extends Item { x: number, w: number, row: number, name: { left: number, width: number, right: boolean, says: string } | null }
const wide = (text: string) => Math.min(260, text.length * 6.4 + 6)
/** Short runs are narrower than they can be drawn. So two that would meet stand below each other, and a name only where it has room. */
function place(items: Item[]): Bar[] {
  const ends: number[] = []
  return items.map(item => {
    const w = Math.max(LEAST, x(item.end ?? (item.kind === 'planned' ? item.start : at.value)) - x(item.start))
    const left = Math.min(x(item.start), width.value - w)
    const says = item.kind === 'planned' ? `${clockOf(item.start)} ${item.title}` : item.title
    const text = item.kind === 'turn' ? 0 : wide(says)
    const right = left + w + 6 + text > width.value
    const from = right ? left - 6 - text : left
    const to = right ? left + w : left + w + (text ? 6 + text : 0)
    const withName = (dense.value ? [0] : [0, 1, 2]).find(r => (ends[r] ?? -9) + 5 <= from)
    const row = text && withName !== undefined ? withName : [0, 1, 2].find(r => (ends[r] ?? -9) + 2 <= left) ?? ends.indexOf(Math.min(...ends))
    const named = text > 0 && withName !== undefined
    ends[row] = Math.max(ends[row] ?? 0, named ? to : left + w)
    return { ...item, x: left, w, row, name: named ? { left: right ? from : left + w + 6, width: text, right, says } : null }
  })
}
const lanes = computed(() => shownLanes.value.map(l => { const bars = place(l.items); return { ...l, bars, rows: Math.max(1, ...bars.map(b => b.row + 1)) } }))
const legend = computed(() => (Object.keys(kinds) as Kind[]).map(k => ({ k, ...kinds[k], n: lanes.value.reduce((n, l) => n + l.bars.filter(b => b.kind === k).length, 0) })).filter(x => x.n))
const sumOf = (l: typeof lanes.value[number]) => {
  const all = l.runs.map(r => r.cost)
  const known = all.filter(c => c.measured !== 'none')
  return costWord({ micros: known.reduce((n, c) => n + c.micros, 0), measured: known.length === all.length ? 'all' : known.length ? 'some' : 'none' })
}

const all = computed(() => lanes.value.flatMap((l, lane) => l.bars.map(bar => ({ bar, lane }))))
const picked = ref('')
/** The stop of the Tab key: where the owner was last, or the newest work. */
const stop = computed(() => all.value.some(a => a.bar.key === picked.value) ? picked.value : (all.value.find(a => a.bar.kind === 'working') ?? all.value[0])?.bar.key)
const shown = ref('')
const tip = computed(() => {
  const it = all.value.find(a => a.bar.key === shown.value)
  const el = it && box.value?.querySelector<HTMLElement>(`[data-lane-row="${it.lane}"]`)
  if (!it || !el || !track.value) return null
  const low = it.lane >= lanes.value.length / 2 && it.lane > 1
  return { b: it.bar, left: Math.max(4, Math.min(track.value.offsetLeft + it.bar.x - 12, box.value!.clientWidth - 304)), top: low ? el.offsetTop - 4 : el.offsetTop + el.offsetHeight + 4, low }
})
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { shown.value = ''; return }
  const here = all.value.findIndex(a => a.bar.key === stop.value)
  if (here < 0) return
  const { bar, lane } = all.value[here]!
  const own = all.value.filter(a => a.lane === lane)
  const near = (n: number) => all.value.filter(a => a.lane === n).sort((a, b) => Math.abs(a.bar.x - bar.x) - Math.abs(b.bar.x - bar.x))[0]
  const i = own.findIndex(a => a.bar === bar)
  const to = { ArrowLeft: own[i - 1], ArrowRight: own[i + 1], ArrowUp: near(lane - 1), ArrowDown: near(lane + 1), Home: own[0], End: own.at(-1) }[e.key]
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
  e.preventDefault()
  if (to) box.value?.querySelector<HTMLElement>(`[data-run="${CSS.escape(to.bar.key)}"]`)?.focus()
}
</script>

<template>
  <Card id="day" title="Today" note="Who did what, and when">
    <template #link><span v-if="d.lanes.agents > lanes.length" class="text-muted-foreground text-xs max-lg:hidden"><span data-n="lanes.shown">{{ lanes.length }}</span> of <span data-n="lanes.agents">{{ d.lanes.agents }}</span> agents</span><More to="/company">All agents</More></template>
    <div ref="box" class="relative border-t pt-2 pr-4 pb-1 pl-4" role="group" aria-label="Runs of today. Left and right go along a lane, up and down go to the next agent." @keydown="onKey" @pointerleave="shown = ''">
      <div class="flex"><span class="w-40 shrink-0" /><div ref="track" class="relative h-5 flex-1" aria-hidden="true"><span v-for="(t, i) in ticks" :key="t" :class="['data absolute text-muted-foreground', i === ticks.length - 1 ? '-translate-x-full' : i ? '-translate-x-1/2' : '', Math.abs(x(t) - x(at)) < 42 && 'invisible']" :style="{ left: `${x(t)}px` }" data-hour>{{ i === ticks.length - 1 ? '24:00' : clockOf(t) }}</span><span class="data -translate-x-1/2 absolute rounded-sm bg-primary px-1 font-medium text-primary-foreground" :style="{ left: `${x(at)}px` }" data-n="day.now">{{ clockOf(at) }}</span></div></div>
      <ul>
        <li v-for="(l, n) in lanes" :key="l.agent.id" class="flex border-t border-border/65 text-[13px]" :data-lane="l.agent.id">
          <div class="flex w-40 shrink-0 items-center gap-2 pr-3"><RoleMark :name="l.agent.name" class="size-5" /><div class="flex-1"><RouterLink :to="`/company/${l.agent.id}`" class="open tap flex items-center leading-4"><span class="truncate">{{ l.agent.name }}</span></RouterLink><p class="truncate text-muted-foreground text-xs leading-4 tabular-nums" :data-n="`lane.${l.agent.id}`">{{ l.runs.length ? `${many(l.runs.length, 'run')}, ${sumOf(l)}` : 'not yet today' }}</p></div></div>
          <div class="relative flex-1" :style="{ height: `${Math.max(dense ? 38 : 42, l.rows * ROW + (dense ? 6 : 10))}px` }" :data-lane-row="n">
            <span v-for="t in ticks" :key="t" class="absolute inset-y-0 w-px bg-border/70" :style="{ left: `${Math.min(width - 1, x(t))}px` }" />
            <span class="absolute inset-y-0 right-0 bg-foreground/[0.025]" :style="{ left: `${x(at)}px` }" />
            <span class="absolute inset-y-0 w-px bg-primary" :style="{ left: `${x(at)}px` }" />
            <template v-for="b in l.bars" :key="b.key">
              <RouterLink :to="b.to" :tabindex="stop === b.key ? 0 : -1" :aria-label="`${b.title}. ${kinds[b.kind].word}, ${b.time}${b.cost ? `, ${b.cost}` : ''}. ${b.agent}, ${b.project}`" class="group/bar absolute flex items-center outline-none" :style="{ left: `${b.x}px`, width: `${b.w}px`, height: `${ROW}px`, top: `calc(50% - ${l.rows * ROW / 2 - b.row * ROW}px)` }" :data-run="b.key" :data-kind="b.kind" @focus="picked = shown = b.key" @blur="shown = ''" @pointerenter="shown = b.key"><span :class="[dense ? 'h-3' : 'h-3.5', 'block w-full rounded-[2px] group-hover/bar:ring-2 group-hover/bar:ring-foreground/40 group-focus-visible/bar:ring-2 group-focus-visible/bar:ring-ring group-focus-visible/bar:ring-offset-2 group-focus-visible/bar:ring-offset-card', kinds[b.kind].look]" /></RouterLink>
              <span v-if="b.name" :class="['pointer-events-none absolute truncate bg-card text-xs', dense ? 'leading-4' : 'leading-5', b.kind === 'working' || b.kind === 'asked' ? 'text-foreground' : 'text-muted-foreground', b.name.right && 'text-right']" :style="{ left: `${b.name.left}px`, width: `${b.name.width}px`, top: `calc(50% - ${l.rows * ROW / 2 - b.row * ROW}px)` }" aria-hidden="true" data-bar-name>{{ b.name.says }}</span>
            </template>
          </div>
        </li>
      </ul>
      <div v-if="tip" :class="['pointer-events-none absolute z-20 w-75 rounded-md border bg-popover px-3 py-2 text-xs shadow-lg', tip.low && '-translate-y-full']" :style="{ left: `${tip.left}px`, top: `${tip.top}px` }" data-day-tip>
        <p class="line-clamp-2 font-medium text-[13px] leading-5">{{ tip.b.title }}</p>
        <p class="truncate text-muted-foreground leading-5">{{ tip.b.agent }}, {{ tip.b.project }}</p>
        <p class="mt-1 flex items-center gap-2 tabular-nums leading-5"><span :class="['size-2.5 shrink-0 rounded-[2px]', kinds[tip.b.kind].look]" />{{ kinds[tip.b.kind].word }}, {{ tip.b.time }}<span class="ml-auto font-medium">{{ tip.b.cost }}</span></p>
      </div>
    </div>
    <p class="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-muted-foreground text-xs" data-legend><span v-for="g in legend" :key="g.k" class="flex items-center gap-1.5"><span :class="['h-2.5 w-3.5 rounded-[2px]', g.look]" /><span><span :data-n="`day.${g.k}`">{{ g.n }}</span> {{ g.word.toLowerCase() }}</span></span></p>
  </Card>
</template>
