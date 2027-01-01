<script setup lang="ts">
import type { HomeWeek } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { barsWord } from './numbers'

/** Seven small bars, one for each day. Today is the last one and the strongest. */
const props = defineProps<{ days: HomeWeek['days'], label: string, bad?: boolean }>()
const top = computed(() => Math.max(1, ...props.days.map(d => d.count)))
</script>

<template>
  <span class="flex h-8 items-end gap-[3px]" role="img" :aria-label="`${label}: ${barsWord(days)}`" :title="barsWord(days)"><span v-for="(d, i) in days" :key="d.day" :class="['w-2 rounded-[1px]', !d.count ? 'bg-foreground/20' : bad ? i === 6 ? 'bg-bad' : 'bg-bad/55' : i === 6 ? 'bg-foreground' : 'bg-foreground/45']" :style="{ height: d.count ? `${Math.max(12, d.count / top * 100)}%` : '2px' }" /></span>
</template>
