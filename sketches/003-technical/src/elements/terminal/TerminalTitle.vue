<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { TerminalIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()
</script>

<template>
  <div
    :class="cn('flex items-center gap-2 data text-muted-foreground', props.class)"
    v-bind="$attrs"
  >
    <TerminalIcon class="size-3.5" />
    <slot>Terminal</slot>
  </div>
</template>
