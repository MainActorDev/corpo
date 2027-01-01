<script setup lang="ts">
import { useNews } from '../state'
import PausedCard from './PausedCard.vue'

/** On the page Needs you, above the questions. */
const { paused } = useNews()
</script>

<template><PausedCard v-for="p in paused" :key="p.schedule.id" :paused="p" class="border-b" /></template>
