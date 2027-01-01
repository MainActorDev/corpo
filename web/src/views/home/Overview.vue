<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import { useWindowSize } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { atLeast } from '../../size'
import { columns, hasCard, quietWords, type CardId } from './cards'
import Late from './Late.vue'
import NumberCard from './NumberCard.vue'
import { numbersOf } from './numbers'
import Quiet from './Quiet.vue'
import Section from './Section.vue'

/** Four number cards on top, and below them all cards in two columns. */
const props = defineProps<{ d: HomeAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const MOST = 2
const wide = atLeast(1200)
const { width } = useWindowSize()
/** In the order of their weight, for two columns and for one. */
const inTwo: CardId[] = ['needs', 'spending', 'live', 'recent', 'agents', 'projects', 'coming', 'problems']
const inOne: CardId[] = ['live', 'agents', 'spending', 'recent', 'projects', 'coming', 'problems']
/** Chosen when the page opens, and again only when a card comes or goes or the width changes. So no card changes its column because of a number in it. */
const cols = shallowRef(columns(inTwo, props.d, MOST))
watch(() => `${width.value} ${inTwo.filter(id => hasCard(id, props.d)).join()}`, () => { cols.value = columns(inTwo, props.d, MOST) })
const quiet = computed(() => quietWords(props.d))
const needs = computed(() => hasCard('needs', props.d))
/** Questions that somebody else answered first. They stay named until the page is left, also when nothing else needs the owner. */
const late = ref<string[]>([])
function onLate(text: string) {
  late.value.push(text)
  emit('reload')
}
</script>

<template>
  <div class="flex flex-col gap-3" data-overview>
    <Late v-if="late.length && !needs" :texts="late" class="rounded-lg border bg-card px-4 py-2.5" />
    <Quiet v-if="quiet.length && !needs" :says="quiet" />
    <Section v-if="!wide && needs" id="needs" :d="d" :most="MOST" :late="late" @late="onLate" />
    <div class="grid grid-cols-2 gap-3 md:grid-cols-4" data-numbers><NumberCard v-for="n in numbersOf(d)" :key="n.id" :n="n" :d="d" class="rounded-lg border bg-card" /></div>
    <Quiet v-if="quiet.length && needs" :says="quiet" />
    <div v-if="wide" class="grid grid-cols-2 items-start gap-3"><div v-for="(col, i) in cols" :key="i" class="flex flex-col gap-3" data-column><Section v-for="id in col" :id="id" :key="id" :d="d" :most="MOST" :late="late" @late="onLate" /></div></div>
    <template v-else><Section v-for="id in inOne.filter(x => hasCard(x, d))" :id="id" :key="id" :d="d" :most="MOST" :late="late" /></template>
  </div>
</template>
