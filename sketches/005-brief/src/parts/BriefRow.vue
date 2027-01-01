<script setup lang="ts">
import type { BriefInfo } from '../../../../server/src/api-types.ts'
import { ThumbsDownIcon, ThumbsUpIcon } from '@lucide/vue'
import { dayName } from '@web/state/format'
import { markWord } from '../state'

/** One line of the list of briefs: day, title and mark. */
defineProps<{ brief: BriefInfo }>()
</script>

<template>
  <span class="block w-full flex-1">
    <span class="flex items-center gap-2 text-muted-foreground text-xs leading-5"><span class="data flex-1">{{ dayName(brief.day) }}</span><span class="flex shrink-0 items-center gap-1" data-row-mark><ThumbsUpIcon v-if="brief.mark === 'useful'" class="size-3" /><ThumbsDownIcon v-else-if="brief.mark" class="size-3" />{{ markWord(brief.mark) }}</span></span>
    <span class="line-clamp-2 text-[13px] leading-5 [overflow-wrap:anywhere]">{{ brief.title }}</span>
  </span>
</template>
