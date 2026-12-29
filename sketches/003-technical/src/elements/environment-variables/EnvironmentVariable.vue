<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { provide } from 'vue'
import { EnvironmentVariableKey } from './context'
import EnvironmentVariableName from './EnvironmentVariableName.vue'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  name: string
  /** Set or missing. The value itself never reaches this page. */
  state: 'set' | 'missing'
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

provide(EnvironmentVariableKey, {
  name: props.name,
  value: '',
})
</script>

<template>
  <div
    :class="
      cn(
        'flex items-center justify-between min-h-8 gap-4',
        props.class,
      )
    "
    v-bind="$attrs"
  >
    <slot>
      <div class="flex items-center gap-2">
        <EnvironmentVariableName />
      </div>
      <slot name="state" />
    </slot>
  </div>
</template>
