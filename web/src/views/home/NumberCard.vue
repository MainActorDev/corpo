<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import type { KeyNumber } from './numbers'
import { computed } from 'vue'
import DayBars from './DayBars.vue'

/** One key number. */
const props = defineProps<{ n: KeyNumber, d: HomeAnswer }>()
/** The card can stand far below. Where it is in view already, only its frame shows that something happened. */
function jump() {
  const card = document.querySelector<HTMLElement>('[data-card=problems]')
  if (!card) return
  card.scrollIntoView({ block: 'nearest' })
  card.querySelector<HTMLElement>('a')?.focus({ preventScroll: true })
  card.dataset.found = ''
  setTimeout(() => { delete card.dataset.found }, 1500)
}
const part = computed(() => Math.min(100, props.d.spent.today.micros / Math.max(1, props.d.spent.limitMicros) * 100))
</script>

<template>
  <div class="flex flex-col px-4 py-3" :data-number="n.id">
    <h2 class="text-[13px] text-muted-foreground leading-5"><RouterLink v-if="n.to" :to="n.to" class="open tap inline-flex items-center hover:text-foreground">{{ n.label }}</RouterLink><button v-else-if="n.id === 'problems' && d.problems.total" type="button" class="open tap inline-flex items-center hover:text-foreground" data-jump @click="jump">{{ n.label }}</button><template v-else>{{ n.label }}</template></h2>
    <div class="flex flex-1 items-end justify-between gap-3">
      <p class="flex flex-wrap items-baseline gap-x-1.5"><span :class="['font-semibold text-[1.75rem] tabular-nums leading-9 tracking-tight', n.value.startsWith('not') && 'text-base!']" :data-n="`${n.id}.value`">{{ n.value }}</span> <span class="text-[13px] text-muted-foreground tabular-nums" :data-n="`${n.id}.of`">{{ n.of }}</span></p>
      <DayBars v-if="n.bars" :days="n.bars" :label="n.id === 'problems' ? 'Stopped tasks' : n.label" :bad="n.id === 'problems'" class="mb-1 shrink-0" />
      <span v-else-if="n.id === 'working'" :class="['mb-1.5 flex max-w-24 shrink-0 flex-wrap justify-end gap-1', d.working.atOnce > 5 && 'max-lg:hidden']" aria-hidden="true"><span v-for="i in d.working.atOnce" :key="i" :class="['size-3.5 rounded-[2px]', i <= d.working.now ? 'bg-primary' : 'border border-foreground/30']" /></span>
    </div>
    <div v-if="n.id === 'spent' && d.spent.today.measured !== 'none'" class="my-1 h-1.5 overflow-hidden rounded-full bg-foreground/12" aria-hidden="true"><div :class="['h-full', d.spent.reached ? 'bg-bad' : 'bg-foreground/70']" :style="{ width: `${part}%` }" /></div>
    <p :class="['text-xs leading-5 tabular-nums', n.strong ? 'font-medium text-bad' : 'text-muted-foreground']" :title="n.title" :data-n="`${n.id}.line`">{{ n.line }}</p>
  </div>
</template>
