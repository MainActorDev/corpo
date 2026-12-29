<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  status: 'added' | 'modified' | 'deleted' | 'renamed'
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

const fileStatusStyles = {
  added: 'text-ok',
  modified: 'text-muted-foreground',
  deleted: 'text-bad',
  renamed: 'text-muted-foreground',
}

const fileStatusLabels = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
}
</script>

<template>
  <span
    :class="
      cn(
        'data font-medium',
        fileStatusStyles[props.status],
        props.class,
      )
    "
    v-bind="$attrs"
  >
    <slot>{{ fileStatusLabels[props.status] }}</slot>
  </span>
</template>
