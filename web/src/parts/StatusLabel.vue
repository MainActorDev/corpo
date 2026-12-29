<script setup lang="ts">
import type { State } from './states'
import { CheckCircleIcon, CircleDashedIcon, ClockIcon, MessageCircleQuestionIcon, PauseCircleIcon, UnplugIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { LoaderIcon } from '../elements/loader'
import { words } from './states'

/** Status is always an icon and a word. The one style for threads and connections. */
const props = defineProps<{ status: State, word?: string, class?: string }>()
const map = {
  working: { icon: null, tint: 'text-foreground' },
  needs: { icon: MessageCircleQuestionIcon, tint: 'text-ask' },
  halted: { icon: PauseCircleIcon, tint: 'text-muted-foreground' },
  waiting: { icon: ClockIcon, tint: 'text-muted-foreground' },
  queued: { icon: CircleDashedIcon, tint: 'text-muted-foreground' },
  done: { icon: CheckCircleIcon, tint: 'text-ok' },
  ok: { icon: CheckCircleIcon, tint: 'text-ok' },
  off: { icon: UnplugIcon, tint: 'text-ask' },
}
const s = computed(() => map[props.status])
</script>

<template>
  <span :class="cn('inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap text-muted-foreground text-xs', props.class)" data-status>
    <span v-if="!s.icon" :class="['inline-flex animate-spin', s.tint]" aria-hidden="true"><LoaderIcon :size="14" /></span>
    <component :is="s.icon" v-else :class="['size-3.5', s.tint]" aria-hidden="true" />
    <span class="truncate">{{ word ?? words[status] }}</span>
  </span>
</template>
