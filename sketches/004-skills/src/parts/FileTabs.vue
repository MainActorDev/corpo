<script setup lang="ts">
const picked = defineModel<string>({ required: true })
defineProps<{ files: string[] }>()
</script>

<template>
  <div class="flex flex-wrap items-center gap-0.5" role="group" aria-label="Files">
    <button v-for="f in files" :key="f" type="button" :aria-pressed="picked === f" :data-file="f" :class="['data tap flex min-h-7 max-w-full items-center rounded-sm px-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', picked === f ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground']" @click="picked = f"><span class="truncate">{{ f }}</span></button>
    <slot />
  </div>
</template>
