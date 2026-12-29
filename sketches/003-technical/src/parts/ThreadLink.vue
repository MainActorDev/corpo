<script setup lang="ts">
import type { ThreadId } from '../state'
import { ChevronRightIcon } from '@lucide/vue'
import { threads } from '../state'
import StatusLabel from './StatusLabel.vue'

/** The way from the project chat into a thread. */
defineProps<{ id: ThreadId, active?: boolean, note?: string }>()
const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <button
    type="button" :data-thread="id" :data-to="`/projects/landing/${id}`" :aria-current="active || undefined"
    :class="['group/link tap flex min-h-8 w-full items-center gap-2.5 px-3 text-left text-[13px] outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', active && 'bg-foreground/5']"
    @click="emit('open')"
  >
    <span class="flex-1 truncate font-medium">{{ threads[id].title }}</span>
    <span v-if="note" class="truncate text-muted-foreground text-xs max-sm:hidden">{{ note }}</span>
    <StatusLabel :status="threads[id].status" :word="active ? 'Open here' : note ? 'Waiting' : undefined" />
    <ChevronRightIcon class="size-3.5 shrink-0 text-muted-foreground" />
  </button>
</template>
