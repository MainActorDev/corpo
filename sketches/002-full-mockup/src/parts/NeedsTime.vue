<script setup lang="ts">
import type { Thread } from '../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { accept, giveTime, question } from '../state'
import AgentPortrait from './AgentPortrait.vue'
import ExamplesFound from './ExamplesFound.vue'

/** A thread that ran into its time limit. `strong` only where it is the one question on screen. */
defineProps<{ thread: Thread, strong?: boolean, plain?: boolean }>()
const emit = defineEmits<{ decided: [] }>()
function run(action: () => void) {
  action()
  emit('decided')
}
</script>

<template>
  <article :data-need="thread.id">
    <div class="flex items-center gap-3">
      <AgentPortrait v-if="!plain" :agent="thread.agent" class="size-11" />
      <div class="flex-1"><h2 :class="['text-balance font-semibold leading-tight tracking-tight', plain ? 'text-base' : 'text-xl']">{{ question(thread) }}</h2></div>
    </div>
    <ExamplesFound v-if="thread.id === 'examples'" :wide="plain" class="mt-4" />
    <p class="mt-3 text-muted-foreground text-sm">It used all {{ thread.limit }} min it had.</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <Button :variant="strong ? 'default' : 'outline'" @click="run(() => giveTime(thread))">Give 10 more min</Button>
      <Button variant="ghost" @click="run(() => accept(thread))">Accept as is</Button>
    </div>
  </article>
</template>
