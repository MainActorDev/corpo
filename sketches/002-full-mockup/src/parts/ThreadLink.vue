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
    :class="['group/link tap flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring/50', active && 'bg-foreground/5']"
    @click="emit('open')"
  >
    <span class="flex-1"><span class="block truncate font-medium max-sm:whitespace-normal">{{ threads[id].title }}</span><span v-if="note" class="block truncate text-muted-foreground text-xs max-sm:whitespace-normal">{{ note }}</span><StatusLabel v-else :status="threads[id].status" class="mt-0.5 sm:hidden" /></span>
    <StatusLabel v-if="!note" :status="threads[id].status" :word="active ? 'Open here' : undefined" class="max-sm:hidden" />
    <ChevronRightIcon class="size-4 shrink-0 text-muted-foreground transition-transform group-hover/link:translate-x-0.5" />
  </button>
</template>
