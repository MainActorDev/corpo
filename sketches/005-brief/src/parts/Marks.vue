<script setup lang="ts" generic="T extends string">
import type { Problem } from '@web/state/api'
import { CheckIcon, MinusIcon, PlusIcon, ThumbsDownIcon, ThumbsUpIcon } from '@lucide/vue'
import Failed from '@web/parts/Failed.vue'

/** Two marks, of which one can be set. The same click takes it back. What is set is filled, has a tick and is bold, so it can be seen without colour. */
defineProps<{ mark: T | null, options: readonly (readonly [T, string])[], label: string, problem?: Problem | null, busy?: boolean }>()
const emit = defineEmits<{ set: [mark: T | null], again: [] }>()
const icons: Record<string, object> = { 'useful': ThumbsUpIcon, 'not useful': ThumbsDownIcon, 'more': PlusIcon, 'less': MinusIcon }
</script>

<template>
  <div>
    <div class="flex flex-wrap gap-1.5" role="group" :aria-label="label" data-marks>
      <button
        v-for="[id, word] in options" :key="id" type="button" :aria-pressed="mark === id" :data-mark="id"
        :class="['flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[13px] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:h-11', mark === id ? 'border-foreground bg-foreground font-semibold text-background' : 'bg-background text-muted-foreground hover:bg-accent hover:text-foreground dark:bg-input/30']"
        @click="emit('set', mark === id ? null : id)"
      ><CheckIcon v-if="mark === id" class="size-3.5" :stroke-width="3" /><component :is="icons[id]" v-else class="size-3.5" />{{ word }}</button>
    </div>
    <Failed :problem="problem ?? null" :busy="busy" what="Not saved." class="mt-1.5" @again="emit('again')" />
  </div>
</template>
