<script setup lang="ts">
import type { DashboardAnswer } from '../missing'
import { atLeast } from '@web/size'
import { computed } from 'vue'
import { columns, hasCard, quietWords, type CardId } from '../layout'
import { numbersOf } from '../numbers'
import Number from '../parts/Number.vue'
import Quiet from '../parts/Quiet.vue'
import Section from '../parts/Section.vue'

/** Design A: four number cards on top, and below them all cards in two columns. */
const props = defineProps<{ d: DashboardAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const MOST = 2
const wide = atLeast(1200)
const order: CardId[] = ['live', 'agents', 'spending', 'recent', 'projects', 'coming', 'problems']
const cols = computed(() => columns(['needs', 'spending', 'live', 'recent', 'agents', 'projects', 'coming', 'problems'], props.d, MOST))
const quiet = computed(() => quietWords(props.d))
const needs = computed(() => hasCard('needs', props.d))
</script>

<template>
  <div class="flex flex-col gap-3" data-overview>
    <Quiet v-if="quiet.length && !needs" :says="quiet" />
    <Section v-if="!wide && needs" id="needs" :d="d" :most="MOST" @reload="emit('reload')" />
    <div class="grid grid-cols-2 gap-3 md:grid-cols-4" data-numbers><Number v-for="n in numbersOf(d)" :key="n.id" :n="n" :d="d" class="rounded-lg border bg-card" /></div>
    <Quiet v-if="quiet.length && needs" :says="quiet" />
    <div v-if="wide" class="grid grid-cols-2 items-start gap-3"><div v-for="(col, i) in cols" :key="i" class="flex flex-col gap-3"><Section v-for="id in col" :id="id" :key="id" :d="d" :most="MOST" @reload="emit('reload')" /></div></div>
    <template v-else><Section v-for="id in order.filter(x => hasCard(x, d))" :id="id" :key="id" :d="d" :most="MOST" /></template>
  </div>
</template>
