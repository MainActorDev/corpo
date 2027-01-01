<script setup lang="ts">
import type { Slot } from '../state'
import HomeFrame from '../parts/HomeFrame.vue'
import TodayNotice from '../parts/TodayNotice.vue'
import ShortBrief from './ShortBrief.vue'
</script>

<template>
  <HomeFrame>
    <!-- Design B: Home only says what is in the brief. It is read on its own page. -->
    <template #default="{ slots }: { slots: Slot[] }">
      <div :class="['divide-y', slots.length > 1 && 'xl:grid xl:grid-cols-2 xl:divide-x xl:divide-y-0']">
        <template v-for="s in slots" :key="s.project.id"><ShortBrief v-if="s.today" :slot_="s" :brief="s.today" :named="slots.length > 1" /><TodayNotice v-else :slot_="s" :named="slots.length > 1" /></template>
      </div>
    </template>
  </HomeFrame>
</template>
