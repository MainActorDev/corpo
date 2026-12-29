<script setup lang="ts">
import { computed } from 'vue'
import { phone } from '../../size'
import type { ThreadId } from '../../state'
import { elapsedOf, isCall, span, stepsFor } from '../../state'

/** Where the time went. The strip is the time used so far, never the limit, so it is no progress bar. */
const props = defineProps<{ thread: ThreadId }>()
const emit = defineEmits<{ show: [id: string] }>()
const elapsed = computed(() => Math.max(1, elapsedOf(props.thread)))
const calls = computed(() => stepsFor(props.thread).filter(isCall))
const pct = (s: number) => `${s / elapsed.value * 100}%`
const ticks = computed(() => {
  const gap = phone.value || elapsed.value > 960 ? 240 : elapsed.value < 200 ? 30 : 120
  return Array.from({ length: Math.ceil((elapsed.value - gap * 0.55) / gap) }, (_, i) => i * gap)
})
</script>

<template>
  <div class="px-4 pt-2.5 pb-1.5 max-md:px-3" data-trace>
    <div class="relative h-5 bg-foreground/[0.09]">
      <component
        :is="phone ? 'span' : 'button'" v-for="s in calls" :key="s.id" :type="phone ? undefined : 'button'" :title="`${span(s.at)} ${s.arg}`" :aria-label="phone ? undefined : `Show step at ${span(s.at)}, ${s.arg}`"
        class="group/tick absolute inset-y-0 flex min-w-2 outline-none focus-visible:ring-2 focus-visible:ring-ring" :style="{ left: pct(s.at), width: s.state === 'running' ? pct(elapsed - s.at) : pct(s.took) }" @click="emit('show', s.id)"
      ><span :class="['h-full', s.state === 'running' || s.took > 20 ? 'w-full' : 'w-[3px]', s.state === 'failed' ? 'bg-bad' : 'bg-foreground/55 group-hover/tick:bg-foreground']" /></component>
    </div>
    <div class="data relative mt-0.5 h-5 text-muted-foreground"><span v-for="t in ticks" :key="t" class="absolute" :style="{ left: pct(t) }">{{ span(t) }}</span><span class="absolute right-0 bg-background pl-2">{{ span(elapsedOf(thread)) }}</span></div>
  </div>
</template>
