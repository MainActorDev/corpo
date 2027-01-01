<script setup lang="ts">
import type { DashboardAnswer } from '../missing'
import { atLeast, phone } from '@web/size'
import { computed } from 'vue'
import { columns, fortnight, hasCard, quietWords, type CardId } from '../layout'
import { numbersOf } from '../numbers'
import Chart from '../parts/Chart.vue'
import More from '../parts/More.vue'
import Number from '../parts/Number.vue'
import Quiet from '../parts/Quiet.vue'
import Section from '../parts/Section.vue'
import { costWord } from '../words'
import DayLanes from './DayLanes.vue'
import DayList from './DayList.vue'

/** Design B: the day stands in the middle, with one lane for each agent. Everything else stands around it. */
const props = defineProps<{ d: DashboardAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const wide = atLeast(1200)
const most = computed(() => wide.value ? 3 : 2)
const has = (id: CardId) => hasCard(id, props.d)
const side = computed(() => (['needs', 'problems'] as const).filter(has))
const cols = computed(() => columns(['recent', 'projects', 'agents', 'coming'], props.d, 3))
const quiet = computed(() => quietWords(props.d))
const rest: CardId[] = ['agents', 'recent', 'projects', 'coming', 'problems']
const sum = computed(() => fortnight(props.d))
const hasDay = computed(() => props.d.lanes.list.length > 0)
</script>

<template>
  <div class="flex flex-col gap-3" data-control>
    <Quiet v-if="quiet.length && !has('needs')" :says="quiet" />
    <Section v-if="!wide && has('needs')" id="needs" :d="d" :most="most" @reload="emit('reload')" />
    <section class="grid grid-cols-2 rounded-lg border bg-card md:grid-cols-4 min-[75rem]:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.9fr)]" aria-label="Key numbers" data-numbers>
      <Number v-for="(n, i) in numbersOf(d)" :key="n.id" :n="n" :d="d" small :class="[i % 2 && 'border-l', i === 2 && 'md:border-l', i > 1 && 'max-md:border-t']" />
      <div class="col-span-full border-t px-4 py-3 min-[75rem]:col-span-1 min-[75rem]:border-t-0 min-[75rem]:border-l" data-card="spending">
        <p class="flex items-center gap-2 text-[13px] text-muted-foreground leading-5"><span class="flex-1">Spent in 14 days <span class="font-semibold text-foreground tabular-nums" data-n="spent14">{{ costWord(sum) }}</span></span><More to="/settings/models">All 30 days</More></p>
        <Chart v-if="sum.measured !== 'none'" :days="d.spent.days" :height="64" small />
      </div>
    </section>
    <Quiet v-if="quiet.length && has('needs')" :says="quiet" />
    <template v-if="wide">
      <div :class="['grid items-start gap-3', side.length && 'grid-cols-[minmax(0,1fr)_22rem]']">
        <div class="flex flex-col gap-3"><DayLanes v-if="hasDay" :d="d" /><Section v-if="has('live')" id="live" :d="d" :most="most" /></div>
        <div v-if="side.length" class="flex flex-col gap-3"><Section v-for="id in side" :id="id" :key="id" :d="d" :most="most" @reload="emit('reload')" /></div>
      </div>
      <div class="grid grid-cols-2 items-start gap-3"><div v-for="(col, i) in cols" :key="i" class="flex flex-col gap-3"><Section v-for="id in col" :id="id" :key="id" :d="d" :most="most" /></div></div>
    </template>
    <template v-else>
      <template v-if="phone"><Section v-if="has('live')" id="live" :d="d" :most="most" /><DayList v-if="hasDay" :d="d" /></template>
      <template v-else><DayLanes v-if="hasDay" :d="d" /><Section v-if="has('live')" id="live" :d="d" :most="most" /></template>
      <Section v-for="id in rest.filter(has)" :id="id" :key="id" :d="d" :most="most" />
    </template>
  </div>
</template>
