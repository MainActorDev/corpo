<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { timeOf } from '../../state/format'
import { zoneWord } from '../../state/schedules'
import { costWord, many, money, sameMidnight } from './words'
import { fortnight } from './cards'
import Card from './Card.vue'
import Chart from './Chart.vue'
import More from './More.vue'

const props = defineProps<{ d: HomeAnswer }>()
const s = computed(() => props.d.spent)
const sum = computed(() => fortnight(props.d))
/** With one day there is nothing to draw. */
const young = computed(() => props.d.since !== null && props.d.since >= props.d.day.start)
</script>

<template>
  <Card id="spending" title="Spending">
    <template #link><More to="/settings/models">All 30 days</More></template>
    <p v-if="sum.measured === 'none'" class="border-t px-4 py-3 text-[13px] text-muted-foreground">The cost is not measured, because your model has no price for each call. Time and tokens still have their limits.</p>
    <p v-else-if="young" class="border-t px-4 py-3 text-[13px] text-muted-foreground"><span class="text-foreground" data-n="spent14">{{ costWord(sum) }}</span> today, with <span data-n="young">{{ many(d.recent.total, 'finished task') }}</span>. From tomorrow on each day gets a bar here.</p>
    <div v-else class="border-t px-4 pt-3 pb-2">
      <p class="mb-1 text-[13px]"><span class="font-semibold tabular-nums" data-n="spent14">{{ costWord(sum) }}</span> <span class="text-muted-foreground">in 14 days</span><span v-if="s.today.heldMicros" class="text-muted-foreground">, with <span class="tabular-nums" data-n="held">{{ money(s.today.heldMicros) }}</span> held for calls that run now</span></p>
      <Chart :days="s.days" :height="186" />
      <p v-if="sum.measured === 'some'" class="mt-1 text-muted-foreground text-xs">Calls of a model without a price are not in it.</p>
    </div>
    <p v-if="!sameMidnight(d.day.start)" class="flex flex-wrap items-center gap-x-1.5 px-4 pb-2.5 text-muted-foreground text-xs max-md:pb-0" data-zone><span>Days start at {{ timeOf(d.day.start) }} here, midnight in {{ zoneWord(d.day.timeZone) }}.</span><RouterLink to="/settings/limits" class="open tap inline-flex items-center justify-center text-foreground max-md:min-w-11">Change</RouterLink></p>
  </Card>
</template>
