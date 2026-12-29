<script setup lang="ts">
/** One setting: what it is on the left, the control on the right. */
defineProps<{ name: string, note?: string, stack?: boolean }>()
</script>

<template>
  <div :class="['flex gap-x-8 gap-y-3 border-b py-5 last:border-b-0', stack ? 'flex-col' : 'items-center max-sm:flex-wrap']" :data-name="name">
    <div class="min-w-40 flex-1"><p class="font-medium">{{ name }}</p><p v-if="note" class="mt-0.5 text-balance text-muted-foreground text-sm">{{ note }}</p></div>
    <slot />
  </div>
</template>
