<script setup lang="ts">
/** One of many, as the list that the browser brings along. */
const picked = defineModel<string>({ required: true })
defineProps<{ options: readonly (readonly [string, string])[], label?: string, id?: string, disabled?: boolean }>()
</script>

<template>
  <select :id="id" v-model="picked" :aria-label="label" :disabled="disabled" class="h-8 w-full rounded-md border border-input bg-background px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 max-md:h-11 max-md:text-base dark:bg-input/30"><option v-for="[value, text] in options" :key="value" :value="value" class="bg-popover">{{ text }}</option></select>
</template>
