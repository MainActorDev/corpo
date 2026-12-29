<script setup lang="ts">
import type { Component, HTMLAttributes } from 'vue'
import type { TestStatusType } from './context'
import {
  CheckCircle2,
  Circle,
  CircleDot,
  XCircle,
} from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { useTestContext } from './context'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

const { status } = useTestContext()

const statusStyles: Record<TestStatusType, string> = {
  passed: 'text-ok',
  failed: 'text-bad',
  skipped: 'text-ask',
  running: 'text-foreground',
}

const statusIcons: Record<TestStatusType, Component> = {
  passed: CheckCircle2,
  failed: XCircle,
  skipped: Circle,
  running: CircleDot,
}
</script>

<template>
  <span
    v-if="status"
    :class="cn('shrink-0', status ? statusStyles[status] : '', props.class)"
    v-bind="$attrs"
  >
    <slot>
      <component
        :is="statusIcons[status]"
        :class="cn('size-3.5', status === 'running' && 'animate-pulse')"
      />
    </slot>
  </span>
</template>
