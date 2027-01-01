<script setup lang="ts">
import Loading from '@web/parts/Loading.vue'
import PageBar from '@web/shell/PageBar.vue'
import KeyCard from '@web/parts/KeyCard.vue'
import { nextTick, ref } from 'vue'
import { useNews } from '../state'
import FirstBrief from './FirstBrief.vue'
import HomeRest from './HomeRest.vue'

/** Home in both designs. Only the brief on top, in the slot, is drawn in two ways. */
const { ready, slots, paused, problem, projects } = useNews()
const box = ref<HTMLElement | null>(null)
defineExpose({ top: async () => { await nextTick(); box.value?.scrollTo({ top: 0 }) } })
</script>

<template>
  <main class="flex flex-col" data-name="Home">
    <PageBar><h1 class="font-semibold text-sm">Home</h1></PageBar>
    <Loading v-if="!ready" class="flex-1" :problem="problem" @retry="projects.reload" />
    <div v-else ref="box" class="flex-1 overflow-y-auto" data-home>
      <KeyCard class="m-4" />
      <div class="border-b" data-name="Brief"><FirstBrief v-if="!slots.length" /><slot v-else :slots="slots" /></div>
      <HomeRest :paused="paused" />
    </div>
  </main>
</template>
