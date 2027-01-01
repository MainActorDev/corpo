<script setup lang="ts">
import type { CardId } from '../layout'
import type { DashboardAnswer } from '../missing'
import Agents from './Agents.vue'
import Coming from './Coming.vue'
import Live from './Live.vue'
import Needs from './Needs.vue'
import Problems from './Problems.vue'
import Projects from './Projects.vue'
import Recent from './Recent.vue'
import Spending from './Spending.vue'

/** One card by its name, so that each design only says which ones stand where. */
defineProps<{ id: CardId, d: DashboardAnswer, most: number }>()
const emit = defineEmits<{ reload: [] }>()
const cards = { agents: Agents, coming: Coming, live: Live, problems: Problems, projects: Projects, recent: Recent, spending: Spending }
</script>

<template><Needs v-if="id === 'needs'" :d="d" :most="most" @reload="emit('reload')" /><component :is="cards[id]" v-else :d="d" /></template>
