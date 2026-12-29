<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { PopoverContent } from '@repo/shadcn-vue/components/ui/popover'
import { cn } from '@repo/shadcn-vue/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <PopoverContent
    :class="
      cn('min-w-60 divide-y overflow-hidden p-0', props.class)
    "
    v-bind="$attrs"
  >
    <slot />
  </PopoverContent>
</template>
