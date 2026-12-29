<script setup lang="ts">
import type { Thread } from '../state'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { atLeast } from '../size'
import { agents, clocks, doneOn, elapsedOf, nowExact, span, startOf, team, threadList, today } from '../state'
import RoleMark from './RoleMark.vue'

/** When each agent worked today. A bar starts and ends with its run, on one clock for everybody. */
const router = useRouter()
const wide = atLeast(1024)
const sec = (t: string) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0)
const from = 7.5 * 3600
const to = computed(() => Math.max(10 * 3600, Math.ceil(sec(nowExact()) / 1800) * 1800))
const pct = (s: number) => `${(s - from) / (to.value - from) * 100}%`
const ticks = computed(() => Array.from({ length: Math.floor((to.value - from) / 1800) + 1 }, (_, i) => from + i * 1800))
const label = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(s % 3600 / 60).padStart(2, '0')}`
const runs = (a: string) => threadList.value.filter(t => t.agent === a && clocks[t.id]!.start && (doneOn[t.id] ?? today) === today)
const tint = (t: Thread) => ({ working: 'bg-primary', needs: 'bg-ask', stopped: 'bg-ask' } as Record<string, string>)[t.status] ?? 'bg-foreground/45'
/** Names stand after a bar, or before it where the day is nearly over. */
const place = (t: Thread) => startOf(t.id) > from + (to.value - from) * 0.6 ? { right: `calc(100% - ${pct(startOf(t.id))})`, paddingRight: '8px' } : { left: pct(startOf(t.id) + elapsedOf(t.id)), paddingLeft: '8px' }
</script>

<template>
  <div class="px-4 pb-4" data-name="Runs today">
    <div class="relative ml-44 h-5 max-md:ml-8"><span v-for="(t, i) in ticks" :key="t" :class="['data absolute text-muted-foreground', i && i === ticks.length - 1 ? '-translate-x-full' : i ? '-translate-x-1/2' : '', !wide && i % 2 && 'hidden']" :style="{ left: pct(t) }">{{ label(t) }}</span></div>
    <ul class="border-t">
      <li v-for="a in team" :key="a" class="flex h-8 items-center border-b border-border/60 text-[13px] max-md:h-11">
        <span class="flex w-44 shrink-0 items-center gap-2.5 max-md:w-8"><RoleMark :agent="a" class="size-4.5" /><span class="truncate max-md:sr-only">{{ agents[a]!.name }}</span></span>
        <span class="relative h-full flex-1">
          <span v-for="t in ticks" :key="t" class="absolute inset-y-0 w-px bg-border/60" :style="{ left: pct(t) }" />
          <component :is="wide ? 'button' : 'span'" v-for="r in runs(a)" :key="r.id" :type="wide ? 'button' : undefined" :title="`${r.title}, ${clocks[r.id]!.start}, ${span(elapsedOf(r.id))}`" :aria-label="wide ? `Open ${r.title}` : undefined" class="absolute inset-y-0 flex min-w-2 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring" :style="{ left: pct(startOf(r.id)), width: `${elapsedOf(r.id) / (to - from) * 100}%` }" @click="router.push(`/projects/landing/${r.id}`)"><span :class="['h-3.5 w-full rounded-[2px]', tint(r)]" /></component>
          <template v-if="wide"><span v-for="r in runs(a)" :key="`${r.id}-name`" class="pointer-events-none absolute inset-y-0 flex max-w-64 items-center text-muted-foreground text-xs" :style="place(r)"><span class="truncate">{{ r.title }}</span></span></template>
          <span class="absolute inset-y-0 w-px bg-primary" :style="{ left: pct(sec(nowExact())) }" />
        </span>
      </li>
    </ul>
  </div>
</template>
