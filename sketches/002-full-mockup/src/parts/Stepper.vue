<script setup lang="ts">
import { MinusIcon, PlusIcon } from '@lucide/vue'

/** A number with a unit, changed in steps. */
const n = defineModel<number>({ required: true })
withDefaults(defineProps<{ label: string, step?: number, min?: number, max?: number, unit?: string }>(), { step: 5, min: 5, max: 600, unit: 'min' })
const key = 'flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40 max-md:size-11'
</script>

<template>
  <div class="inline-flex shrink-0 items-center rounded-lg border bg-background" role="group" :aria-label="label">
    <button type="button" :class="key" :aria-label="`Less: ${label}`" :disabled="n <= min" @click="n = Math.max(min, n - step)"><MinusIcon class="size-4" /></button>
    <span class="min-w-16 text-center font-medium text-sm tabular-nums" aria-live="polite">{{ n }} {{ unit }}</span>
    <button type="button" :class="key" :aria-label="`More: ${label}`" :disabled="n >= max" @click="n = Math.min(max, n + step)"><PlusIcon class="size-4" /></button>
  </div>
</template>
