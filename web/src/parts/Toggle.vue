<script setup lang="ts">
/** On or off. The thumb is a real element, so the design tool can read it. */
const on = defineModel<boolean>({ required: true })
defineProps<{ label: string, disabled?: boolean }>()
</script>

<template>
  <button type="button" role="switch" :aria-checked="on" :aria-label="label" :disabled="disabled" class="tap group/sw inline-flex shrink-0 items-center gap-2 rounded-md outline-none disabled:opacity-50 max-md:min-w-11 max-md:justify-end" @click="on = !on">
    <span class="w-5 text-right text-muted-foreground text-xs">{{ on ? 'On' : 'Off' }}</span>
    <span :class="['flex h-[18px] w-8 items-center rounded-[5px] p-0.5 transition-colors group-focus-visible/sw:ring-2 group-focus-visible/sw:ring-ring', on ? 'justify-end bg-primary' : 'justify-start bg-foreground/25']"><span class="h-full w-3.5 rounded-[3px] bg-background" /></span>
  </button>
</template>
