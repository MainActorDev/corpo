<script setup lang="ts">
import type { Component, HTMLAttributes } from 'vue'
import type { TestStatusType } from './context'
import {
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDot,
  XCircle,
} from '@lucide/vue'
import { CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { useTestSuiteContext } from './context'

type TestSuiteNameProps = InstanceType<typeof CollapsibleTrigger>['$props']

interface Props extends /* @vue-ignore */ TestSuiteNameProps {
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

const context = useTestSuiteContext()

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
  <CollapsibleTrigger
    v-if="context"
    :class="cn(
      'group flex w-full items-center gap-2 min-h-8 px-3 max-md:min-h-11 text-left transition-colors hover:bg-muted/50',
      props.class,
    )"
    v-bind="$attrs"
  >
    <ChevronRight
      class="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
    />
    <span :class="cn('shrink-0', statusStyles[context.status])">
      <component
        :is="statusIcons[context.status]"
        :class="cn('size-3.5', context.status === 'running' && 'animate-pulse')"
      />
    </span>
    <span class="data font-medium">
      <slot>{{ context.name }}</slot>
    </span>
  </CollapsibleTrigger>
</template>
