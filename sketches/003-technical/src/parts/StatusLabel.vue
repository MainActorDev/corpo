<script setup lang="ts">
import type { State } from './states'
import { CheckCircleIcon, CircleDashedIcon, ClockIcon, MessageCircleQuestionIcon, PauseCircleIcon, RefreshCwIcon, TimerOffIcon, UnplugIcon, XCircleIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { LoaderIcon } from '../elements/loader'

/** Status is always an icon and a word. The one style for threads, runs, files and connections. */
const props = defineProps<{ status: State, word?: string, class?: string }>()
const map = {
  working: { word: 'Working', icon: null, tint: 'text-foreground' },
  needs: { word: 'Needs you', icon: MessageCircleQuestionIcon, tint: 'text-ask' },
  stopped: { word: 'Stopped at limit', icon: TimerOffIcon, tint: 'text-ask' },
  halted: { word: 'Stopped by you', icon: PauseCircleIcon, tint: 'text-muted-foreground' },
  waiting: { word: 'Waiting its turn', icon: ClockIcon, tint: 'text-muted-foreground' },
  done: { word: 'Done', icon: CheckCircleIcon, tint: 'text-ok' },
  free: { word: 'Free', icon: CircleDashedIcon, tint: 'text-muted-foreground' },
  failed: { word: 'Failed', icon: XCircleIcon, tint: 'text-bad' },
  review: { word: 'Waits for you', icon: MessageCircleQuestionIcon, tint: 'text-ask' },
  approved: { word: 'Approved', icon: CheckCircleIcon, tint: 'text-ok' },
  changes: { word: 'Changes asked', icon: RefreshCwIcon, tint: 'text-muted-foreground' },
  ok: { word: 'Connected', icon: CheckCircleIcon, tint: 'text-ok' },
  off: { word: 'Disconnected', icon: UnplugIcon, tint: 'text-ask' },
}
const s = computed(() => map[props.status])
</script>

<template>
  <span :class="cn('inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground text-xs', props.class)" data-status>
    <span v-if="!s.icon" :class="['inline-flex animate-spin', s.tint]" aria-hidden="true"><LoaderIcon :size="14" /></span>
    <component :is="s.icon" v-else :class="['size-3.5', s.tint]" aria-hidden="true" />
    <span class="truncate">{{ word ?? s.word }}</span>
  </span>
</template>
