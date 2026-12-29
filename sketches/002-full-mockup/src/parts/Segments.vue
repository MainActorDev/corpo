<script setup lang="ts" generic="T extends string">
/** Two to four choices in one strip. */
const picked = defineModel<T>({ required: true })
defineProps<{ options: readonly (readonly [T, string])[], label: string, small?: boolean }>()
</script>

<template>
  <div class="inline-flex max-w-full rounded-lg bg-muted p-1" role="group" :aria-label="label">
    <button v-for="[id, text] in options" :key="id" type="button" :aria-pressed="picked === id" :class="['tap flex-1 whitespace-nowrap rounded-md text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', small ? 'h-7 px-2.5' : 'h-8 px-3', picked === id ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground']" @click="picked = id">{{ text }}</button>
  </div>
</template>
