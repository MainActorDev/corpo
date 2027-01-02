<script setup lang="ts">
import type { StepLine } from '../../../../server/src/api-types.ts'
import { now } from '../../state/clock'
import { span } from '../../state/format'
import { toolOfPlugin, toolWord } from '../../state/plugin-tools'
import { stepIcon, stepText } from './icons'

/** The step a run is at, in one line, and how long it has been at it. */
defineProps<{ step: StepLine, bare?: boolean }>()
</script>

<template>
  <span class="flex items-center gap-2 text-muted-foreground" data-step-now><component :is="stepIcon(step)" v-if="!bare" class="size-3.5 shrink-0" /><span :class="['truncate', step.kind === 'tool' && !toolOfPlugin(step.tool) ? 'data' : 'text-[13px]']"><span v-if="step.kind === 'tool'" class="mr-2">{{ toolWord(step.tool) }}</span><span :class="step.kind === 'tool' && 'text-foreground'">{{ stepText(step) }}</span></span><span v-if="step.state === 'running'" class="data shrink-0" data-step-time><span class="sr-only">for </span>{{ span(now - step.startedAt) }}</span></span>
</template>
