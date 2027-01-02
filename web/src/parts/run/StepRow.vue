<script setup lang="ts">
import type { Placed } from '../../state/steps'
import { CheckIcon, ChevronRightIcon, XIcon } from '@lucide/vue'
import { CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { computed } from 'vue'
import { LoaderIcon } from '../../elements/loader'
import { Tool, ToolContent } from '../../elements/tool'
import { now } from '../../state/clock'
import { count, span, took } from '../../state/format'
import { toolOfPlugin, toolWord } from '../../state/plugin-tools'
import { stepIcon, stepText } from './icons'
import StepBody from './StepBody.vue'

/** One step of a run: one line until it is opened. `models`: the task used more than one, so the line names the one it called. */
const props = defineProps<{ placed: Placed, thread: string, models?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const step = computed(() => props.placed.step)
const busy = computed(() => step.value.state === 'running')
const time = computed(() => busy.value ? took(now.value - step.value.startedAt) : props.placed.ms === null || (step.value.kind !== 'tool' && step.value.kind !== 'model') ? '' : took(props.placed.ms))
const more = computed(() => busy.value || !!step.value.usage || Object.values(step.value.detail).some(Boolean))
const line = 'flex min-h-7 w-full items-center gap-2.5 px-4 text-left outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11 max-md:gap-2 max-md:px-3'
const at = 'data w-9 shrink-0 text-right text-muted-foreground'
</script>

<template>
  <div v-if="!more" class="flex items-start gap-2.5 px-4 py-1.5 max-md:gap-2 max-md:px-3" :data-step="step.id" :data-kind="step.kind">
    <span :class="at">{{ span(placed.at) }}</span><component :is="stepIcon(step)" class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><p class="flex-1 text-[13px] text-muted-foreground leading-5 [overflow-wrap:anywhere]">{{ step.target }}</p>
  </div>

  <Tool v-else v-model:open="open" class="mb-0 rounded-none border-0" :data-step="step.id" :data-kind="step.kind" :data-state-of-step="step.state">
    <CollapsibleTrigger :class="[line, step.state === 'failed' && 'bg-bad/[0.07] hover:bg-bad/10']">
      <span :class="at">{{ span(placed.at) }}</span>
      <component :is="stepIcon(step)" class="size-3.5 shrink-0 text-muted-foreground" />
      <span v-if="step.title" class="flex-1 truncate text-[13px]" data-step-title>{{ step.title }}<span v-if="step.target" class="data ml-2.5 text-muted-foreground max-sm:hidden">{{ step.target }}</span></span>
      <span v-else-if="toolOfPlugin(step.tool)" class="flex-1 truncate text-[13px]" data-plugin-tool>{{ toolWord(step.tool) }}</span>
      <span v-else-if="step.kind === 'tool'" class="data flex-1 truncate"><span :class="step.target ? 'text-muted-foreground max-sm:hidden' : ''">{{ step.tool }}</span><span v-if="step.target" class="text-foreground sm:ml-2.5">{{ step.target }}</span></span>
      <span v-else :class="['flex-1 truncate text-[13px]', step.kind === 'model' && 'text-muted-foreground']"><span v-if="step.kind === 'owner'" class="font-medium">You: </span>{{ stepText(step) }}</span>
      <span v-if="models && step.model" class="data max-w-40 shrink-0 truncate text-muted-foreground max-sm:max-w-24" :title="step.model" data-step-model>{{ step.model }}</span>
      <span class="data flex shrink-0 items-center gap-1.5">
        <template v-if="busy"><span class="inline-flex animate-spin" aria-hidden="true"><LoaderIcon :size="12" /></span><span>running</span></template>
        <template v-else-if="step.state === 'failed'"><XIcon class="size-3 text-bad" /><span class="text-bad">failed</span></template>
        <span v-else-if="step.usage" class="text-muted-foreground">{{ count(step.usage.tokens) }} tokens</span>
        <CheckIcon v-else-if="step.kind === 'tool'" class="size-3 text-ok" aria-label="done" />
        <span v-else-if="step.kind === 'question'" class="text-muted-foreground">{{ step.detail.result === null ? step.endedAt === null ? 'open' : 'closed' : 'answered' }}</span>
      </span>
      <span class="data w-12 shrink-0 text-right text-muted-foreground max-sm:hidden">{{ time }}</span>
      <ChevronRightIcon :class="['size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90']" />
    </CollapsibleTrigger>
    <ToolContent class="animate-none!"><div class="px-3 pt-1 pb-3"><StepBody :step="step" :thread="thread" /></div></ToolContent>
  </Tool>
</template>
