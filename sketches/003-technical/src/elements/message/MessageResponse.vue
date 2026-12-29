<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>

<template>
  <div :class="cn('size-full leading-relaxed [&>*:first-child]:mt-0! [&>*:last-child]:mb-0!', props.class)" v-bind="$attrs">
    <slot />
  </div>
</template>
