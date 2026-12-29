<script setup lang="ts">
import type { Thread } from './story'
import { CheckCircleIcon, ClockIcon, MessageCircleQuestionIcon, TimerOffIcon } from '@lucide/vue'
import { computed } from 'vue'
import { LoaderIcon } from '../elements/loader'
import { isOpenQuestion } from './story'

const props = defineProps<{ thread: Thread, ask?: boolean }>()
const map = {
  working: { word: 'Working', icon: null, tint: 'text-blue-600 dark:text-blue-400' },
  needs: { word: 'Needs you', icon: MessageCircleQuestionIcon, tint: 'text-yellow-600 dark:text-yellow-400' },
  stopped: { word: 'Stopped at limit', icon: TimerOffIcon, tint: 'text-orange-600 dark:text-orange-400' },
  waiting: { word: 'Waiting its turn', icon: ClockIcon, tint: 'text-muted-foreground' },
  done: { word: 'Done', icon: CheckCircleIcon, tint: 'text-green-600 dark:text-green-400' },
}
const s = computed(() => map[props.thread.status])
</script>

<template>
  <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground text-xs" data-status>
    <span v-if="!s.icon" :class="['inline-flex animate-spin', s.tint]" aria-hidden="true"><LoaderIcon :size="14" /></span>
    <component :is="s.icon" v-else :class="['size-3.5', s.tint]" aria-hidden="true" />
    <span>{{ ask && thread.ask && isOpenQuestion(thread) ? thread.ask : s.word }}</span>
    <span v-if="thread.status === 'working'" class="tabular-nums">{{ thread.used }} of {{ thread.limit }} min</span>
  </span>
</template>
