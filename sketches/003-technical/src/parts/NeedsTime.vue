<script setup lang="ts">
import type { Thread } from '../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { accept, agents, elapsedOf, giveTime, question, span } from '../state'
import RoleMark from './RoleMark.vue'
import ExamplesFound from './ExamplesFound.vue'
import RunId from './run/RunId.vue'

/** A thread that ran into its time limit. `strong` only where it is the one question on screen. */
defineProps<{ thread: Thread, strong?: boolean, plain?: boolean }>()
const emit = defineEmits<{ decided: [] }>()
function run(action: () => void) {
  action()
  emit('decided')
}
</script>

<template>
  <article :class="plain ? 'rounded-md border border-ask/50 bg-card p-3' : 'flex flex-col p-4'" :data-need="thread.id" :role="plain ? 'group' : undefined" :aria-label="plain ? 'Time limit reached' : undefined">
    <div class="flex items-center gap-3">
      <RoleMark v-if="!plain" :agent="thread.agent" class="size-8" />
      <div class="flex-1"><h3 class="text-balance font-semibold text-base leading-5">{{ question(thread) }}</h3><p class="data mt-0.5 flex flex-wrap items-center gap-x-3 text-muted-foreground"><template v-if="!plain"><span class="font-sans">{{ agents[thread.agent]!.name }}</span><RunId :thread="thread.id" /></template><span>{{ span(elapsedOf(thread.id)) }} of {{ span(thread.limit * 60) }} used</span></p></div>
    </div>
    <ExamplesFound v-if="thread.id === 'examples'" class="mt-3" />
    <div class="mt-3 flex flex-wrap gap-2">
      <Button :variant="strong ? 'default' : 'outline'" @click="run(() => giveTime(thread))">Give 10 more min</Button>
      <Button variant="ghost" @click="run(() => accept(thread))">Accept as is</Button>
    </div>
  </article>
</template>
