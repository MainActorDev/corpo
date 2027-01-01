<script setup lang="ts">
import type { CardId } from './cards'
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import Agents from './Agents.vue'
import Coming from './Coming.vue'
import Live from './Live.vue'
import Needs from './Needs.vue'
import Problems from './Problems.vue'
import Projects from './Projects.vue'
import Recent from './Recent.vue'
import Spending from './Spending.vue'

/** One card by its name, so that Overview.vue only says which ones stand where. */
defineProps<{ id: CardId, d: HomeAnswer, most: number, late: string[] }>()
const emit = defineEmits<{ late: [text: string] }>()
const cards = { agents: Agents, coming: Coming, live: Live, problems: Problems, projects: Projects, recent: Recent, spending: Spending }
</script>

<template><Needs v-if="id === 'needs'" :d="d" :most="most" :late="late" @late="emit('late', $event)" /><component :is="cards[id]" v-else :d="d" /></template>
