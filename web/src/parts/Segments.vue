<script setup lang="ts" generic="T extends string">
/** Two to four choices in one strip. */
const picked = defineModel<T>({ required: true })
defineProps<{ options: readonly (readonly [T, string])[], label: string }>()
</script>

<template>
  <div class="inline-flex max-w-full gap-0.5" role="group" :aria-label="label">
    <button v-for="[id, text] in options" :key="id" type="button" :aria-pressed="picked === id" :data-kind="id" :class="['tap flex h-6 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm px-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:min-w-11', picked === id ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground']" @click="picked = id">{{ text }}<slot :id="id" /></button>
  </div>
</template>
