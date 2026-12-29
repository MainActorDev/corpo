<script setup lang="ts">
import { MinusIcon, PlusIcon } from '@lucide/vue'

/** A number with a unit, changed in steps. */
const n = defineModel<number>({ required: true })
const props = withDefaults(defineProps<{ label: string, step?: number, min: number, max: number, unit?: string }>(), { step: 5, unit: 'min' })
/** To the next full step, so that 1 goes to 5 and not to 6. */
const less = () => n.value = Math.max(props.min, (Math.ceil(n.value / props.step) - 1) * props.step)
const more = () => n.value = Math.min(props.max, (Math.floor(n.value / props.step) + 1) * props.step)
const key = 'flex size-7 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-disabled:opacity-40 max-md:size-11'
</script>

<template>
  <!-- A button at its end keeps the focus, so it is only marked as off. -->
  <div class="inline-flex shrink-0 items-center rounded-md border" role="group" :aria-label="label">
    <button type="button" :class="key" :aria-label="`Less: ${label}`" :aria-disabled="n <= min || undefined" @click="n > min && less()"><MinusIcon class="size-3.5" /></button>
    <span class="min-w-16 text-center data" aria-live="polite" data-number>{{ n }} {{ unit }}</span>
    <button type="button" :class="key" :aria-label="`More: ${label}`" :aria-disabled="n >= max || undefined" @click="n < max && more()"><PlusIcon class="size-3.5" /></button>
  </div>
</template>
