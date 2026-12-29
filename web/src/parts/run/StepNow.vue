<script setup lang="ts">
import type { StepLine } from '../../../../server/src/api-types.ts'
import { stepIcon, stepText } from './icons'

/** The step a run is at, in one line. */
defineProps<{ step: StepLine, bare?: boolean }>()
</script>

<template>
  <span class="flex items-center gap-2 text-muted-foreground" data-step-now><component :is="stepIcon(step)" v-if="!bare" class="size-3.5 shrink-0" /><span :class="['truncate', step.kind === 'tool' ? 'data' : 'text-[13px]']"><span v-if="step.kind === 'tool'" class="mr-2">{{ step.tool }}</span><span :class="step.kind === 'tool' && 'text-foreground'">{{ stepText(step) }}</span></span></span>
</template>
