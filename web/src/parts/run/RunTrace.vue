<script setup lang="ts">
import type { Placed } from '../../state/steps'
import { computed } from 'vue'
import { now } from '../../state/clock'
import { span } from '../../state/format'
import { toolWord } from '../../state/plugin-tools'
import { isCall } from '../../state/steps'
import { phone } from '../../size'
import { stepText } from './icons'

/** Where the time went. The strip is the time used so far, never the limit, so it is no progress bar. */
const props = defineProps<{ steps: Placed[], elapsed: number }>()
const emit = defineEmits<{ show: [id: string] }>()
const calls = computed(() => props.steps.filter(p => isCall(p.step)))
/** The clocks of steps and of the whole task are kept apart by the server and can differ by a moment. */
const whole = computed(() => Math.max(1, props.elapsed, ...props.steps.map(p => p.at + (p.ms ?? 0))))
const pct = (ms: number) => `${Math.min(100, ms / whole.value * 100)}%`
const lasts = (p: Placed) => p.step.state === 'running' ? Math.max(0, now.value - p.step.startedAt) : p.ms ?? 0
const name = (p: Placed) => `${toolWord(p.step.tool)} ${stepText(p.step)}`.trim()
const ticks = computed(() => {
  const s = whole.value / 1000
  const gap = s < 30 ? 5 : s < 200 ? 30 : phone.value || s > 960 ? Math.max(240, Math.ceil(s / 480) * 60) : 120
  return Array.from({ length: Math.max(0, Math.ceil((s - gap * 0.55) / gap)) }, (_, i) => i * gap * 1000)
})
</script>

<template>
  <div class="px-4 pt-2.5 pb-1.5 max-md:px-3" data-trace>
    <div class="relative h-5 overflow-hidden bg-foreground/[0.09]">
      <component
        :is="phone ? 'span' : 'button'" v-for="p in calls" :key="p.step.id" :type="phone ? undefined : 'button'" :title="`${span(p.at)} ${name(p)}`" :aria-label="phone ? undefined : `Show step at ${span(p.at)}, ${name(p)}`"
        class="group/tick absolute inset-y-0 flex min-w-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" :style="{ left: `min(${pct(p.at)}, 100% - 0.5rem)`, width: pct(lasts(p)) }" @click="emit('show', p.step.id)"
      ><span :class="['h-full', p.step.state === 'running' || lasts(p) > 20_000 ? 'w-full' : 'w-[3px]', p.step.state === 'failed' ? 'bg-bad' : 'bg-foreground/55 group-hover/tick:bg-foreground']" /></component>
    </div>
    <div class="data relative mt-0.5 h-5 text-muted-foreground"><span v-for="t in ticks" :key="t" class="absolute" :style="{ left: pct(t) }">{{ span(t) }}</span><span class="absolute right-0 bg-background pl-2">{{ span(elapsed) }}</span></div>
  </div>
</template>
