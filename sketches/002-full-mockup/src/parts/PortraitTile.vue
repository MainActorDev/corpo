<script setup lang="ts">
import type { AgentId } from '../state'
import { cn } from '@repo/shadcn-vue/lib/utils'
import AgentPortrait from './AgentPortrait.vue'
import { colourOf } from './looks'

/** A person, large, standing at the bottom of their own colour. */
const props = defineProps<{ agent: AgentId, class?: string, art?: string }>()
</script>

<template>
  <span :class="cn('relative flex items-end justify-center overflow-hidden rounded-xl', props.class)" :style="{ background: colourOf(agent) }" aria-hidden="true"><AgentPortrait :agent="agent" bust :class="cn('h-auto w-[116%] max-w-none shrink-0', art)" /></span>
</template>
