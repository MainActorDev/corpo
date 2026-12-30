<script setup lang="ts">
import type { ThreadLine } from '../../../server/src/api-types.ts'
import { ChevronRightIcon } from '@lucide/vue'
import { statusOf, wordOf } from '../state/format'
import StatusLabel from './StatusLabel.vue'

/** The way from the project chat into a thread. */
defineProps<{ project: string, thread: ThreadLine, active?: boolean, note?: string }>()
</script>

<template>
  <RouterLink
    :to="`/projects/${project}/${thread.id}`" :data-thread="thread.id" :aria-current="active || undefined"
    :class="['group/link tap flex min-h-8 w-full items-center gap-2.5 px-3 text-left text-[13px] outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', active && 'bg-foreground/5']"
  >
    <span class="flex-1 truncate font-medium">{{ thread.title }}</span>
    <span v-if="note" class="truncate text-muted-foreground text-xs max-sm:hidden">{{ note }}</span>
    <StatusLabel v-if="thread.task" :status="statusOf[thread.task.state]" :word="wordOf(thread.task)" />
    <ChevronRightIcon class="size-3.5 shrink-0 text-muted-foreground" />
  </RouterLink>
</template>
