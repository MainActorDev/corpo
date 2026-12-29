<script setup lang="ts">
import type { DocId, ThreadId } from '../shared/story'
import { ArrowRightIcon } from '@lucide/vue'
import { Progress } from '@repo/shadcn-vue/components/ui/progress'
import { computed } from 'vue'
import DocRow from '../shared/DocRow.vue'
import StatusLabel from '../shared/StatusLabel.vue'
import { threads, ui } from '../shared/story'

const emit = defineEmits<{ doc: [doc: DocId], go: [id: ThreadId] }>()
const thread = computed(() => threads[ui.thread!])
const linked = computed<{ label: string, id: ThreadId } | null>(() => {
  if (thread.value.id === 'brief')
    return { label: 'Next', id: 'post' }
  if (thread.value.id === 'post')
    return { label: 'Waits for', id: 'brief' }
  return null
})
</script>

<template>
  <section class="flex h-full flex-col" aria-label="Thread details">
    <header class="flex h-14 shrink-0 items-center border-b px-5">
      <h2 class="font-medium text-sm">Details</h2>
    </header>
    <div class="flex-1 space-y-8 overflow-y-auto p-5">
      <div v-if="thread.id !== 'post'">
        <h3 class="mb-2 text-muted-foreground text-xs">Received</h3>
        <DocRow doc="comparison" @open="emit('doc', 'comparison')" />
      </div>
      <div>
        <h3 class="mb-2 text-muted-foreground text-xs">Time limit</h3>
        <p class="font-semibold text-2xl tabular-nums tracking-tight">
          {{ thread.used }}<span class="font-normal text-base text-muted-foreground"> of {{ thread.limit }} min</span>
        </p>
        <Progress class="mt-3 h-1.5" aria-label="Time used" :model-value="thread.used / thread.limit * 100" />
      </div>
      <div v-if="linked">
        <h3 class="mb-2 text-muted-foreground text-xs">{{ linked.label }}</h3>
        <button
          type="button" class="group/link -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
          @click="emit('go', linked.id)"
        >
          <span class="flex-1">
            <span class="block truncate font-medium text-sm">{{ threads[linked.id].title }}</span>
            <StatusLabel :thread="threads[linked.id]" class="mt-0.5" />
          </span>
          <ArrowRightIcon class="size-4 text-muted-foreground" />
        </button>
      </div>
    </div>
  </section>
</template>
