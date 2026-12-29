<script setup lang="ts">
import type { ModelId } from './context'
import { Popover } from '@repo/shadcn-vue/components/ui/popover'
import { computed, provide } from 'vue'
import { ContextKey } from './context'

interface Props {
  usedTokens: number
  maxTokens: number
  modelId?: ModelId
}

const props = defineProps<Props>()

provide(ContextKey, {
  usedTokens: computed(() => props.usedTokens),
  maxTokens: computed(() => props.maxTokens),
  modelId: computed(() => props.modelId),
})
</script>

<template>
  <Popover>
    <slot />
  </Popover>
</template>
