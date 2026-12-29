<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
  language: string
}>()

</script>

<template>
  <div
    :class="cn(
      'group relative w-full overflow-hidden rounded-md border bg-card text-foreground',
      props.class,
    )"
    :data-language="props.language"
    v-bind="$attrs"
  >
    <slot />
  </div>
</template>
