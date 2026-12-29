<script setup lang="ts">
/** On or off. The thumb is a real element, so the design tool can read it. */
const on = defineModel<boolean>({ required: true })
defineProps<{ label: string, disabled?: boolean }>()
</script>

<template>
  <button type="button" role="switch" :aria-checked="on" :aria-label="label" :disabled="disabled" class="tap group/sw inline-flex shrink-0 items-center rounded-full outline-none disabled:opacity-50 max-md:min-w-11 max-md:justify-end" @click="on = !on">
    <span :class="['flex h-6 w-10 items-center rounded-full p-0.5 transition-colors group-focus-visible/sw:ring-[3px] group-focus-visible/sw:ring-ring/50', on ? 'justify-end bg-foreground' : 'justify-start bg-foreground/25']"><span class="size-5 rounded-full bg-background shadow-sm" /></span>
  </button>
</template>
