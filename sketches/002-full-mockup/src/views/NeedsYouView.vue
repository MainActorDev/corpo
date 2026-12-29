<script setup lang="ts">
import { CheckCircleIcon } from '@lucide/vue'
import NeedsDirection from '../parts/NeedsDirection.vue'
import NeedsTime from '../parts/NeedsTime.vue'
import PageBar from '../shell/PageBar.vue'
import { needsYou } from '../state'
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold">Needs you</h1></PageBar>
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-2xl divide-y px-4">
        <template v-for="t in needsYou" :key="t.id"><NeedsDirection v-if="t.status === 'needs'" class="py-7" /><NeedsTime v-else :thread="t" class="py-7" /></template>
      </div>
      <div v-if="!needsYou.length" class="flex flex-col items-center gap-3 py-32 text-muted-foreground"><CheckCircleIcon class="size-8 text-green-600 dark:text-green-400" /><p>Nothing needs you right now</p></div>
    </div>
  </main>
</template>
