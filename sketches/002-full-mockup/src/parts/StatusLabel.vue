<script setup lang="ts">
import type { Status, Thread } from '../state'
import { CheckCircleIcon, ClockIcon, MessageCircleQuestionIcon, MoonIcon, PauseCircleIcon, TimerOffIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { LoaderIcon } from '../elements/loader'

/** Status is always an icon and a word. */
const props = defineProps<{ status: Status | 'free', thread?: Thread, time?: boolean, wrap?: boolean, word?: string, class?: string }>()
const map = {
  working: { word: 'Working', icon: null, tint: 'text-foreground' },
  needs: { word: 'Needs you', icon: MessageCircleQuestionIcon, tint: 'text-yellow-600 dark:text-yellow-400' },
  stopped: { word: 'Stopped at limit', icon: TimerOffIcon, tint: 'text-orange-600 dark:text-orange-400' },
  halted: { word: 'Stopped by you', icon: PauseCircleIcon, tint: 'text-muted-foreground' },
  waiting: { word: 'Waiting its turn', icon: ClockIcon, tint: 'text-muted-foreground' },
  done: { word: 'Done', icon: CheckCircleIcon, tint: 'text-green-600 dark:text-green-400' },
  free: { word: 'Free', icon: MoonIcon, tint: 'text-muted-foreground' },
}
const s = computed(() => map[props.status])
</script>

<template>
  <span :class="cn('inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground text-xs', props.class)" data-status>
    <span v-if="!s.icon" :class="['inline-flex animate-spin', s.tint]" aria-hidden="true"><LoaderIcon :size="14" /></span>
    <component :is="s.icon" v-else :class="['size-3.5', s.tint]" aria-hidden="true" />
    <span :class="wrap ? 'whitespace-normal leading-snug' : 'truncate'">{{ word ?? s.word }}</span>
    <span v-if="time && thread && status === 'working'" class="tabular-nums">{{ thread.used }} min used, {{ thread.limit }} min limit</span>
  </span>
</template>
