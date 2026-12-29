<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { AlertTriangleIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()
</script>

<template>
  <div
    :class="cn(
      'flex flex-1 items-center gap-2 overflow-hidden',
      props.class,
    )"
    v-bind="$attrs"
  >
    <AlertTriangleIcon class="size-3.5 shrink-0 text-bad" />
    <slot />
  </div>
</template>
