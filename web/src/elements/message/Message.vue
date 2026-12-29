<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

const props = defineProps<{ from: 'user' | 'assistant', class?: HTMLAttributes['class'] }>()
</script>

<template>
  <div
    :class="cn(
      'group flex w-full max-w-[80%] gap-2',
      props.from === 'user' ? 'is-user ml-auto justify-end' : 'is-assistant',
      props.class,
    )"
  >
    <slot />
  </div>
</template>
