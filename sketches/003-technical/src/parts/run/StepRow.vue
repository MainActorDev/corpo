<script setup lang="ts">
import type { Step, Thread } from '../../state'
import { BrainIcon, CheckIcon, ChevronRightIcon, SquareIcon, XIcon } from '@lucide/vue'
import { CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { computed } from 'vue'
import { LoaderIcon } from '../../elements/loader'
import { Reasoning, ReasoningContent } from '../../elements/reasoning'
import { Tool, ToolContent } from '../../elements/tool'
import { elapsedOf, progressOf, span, took } from '../../state'
import RoleMark from '../RoleMark.vue'
import { stepIcon } from './icons'
import StepBody from './StepBody.vue'

/** One step of a run: one line until it is opened. */
const props = defineProps<{ step: Step, thread: Thread, short?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
/** A step that was cut off took only until the run stood still. */
const time = computed(() => took(props.step.state === 'ok' || props.step.state === 'failed' ? props.step.took : Math.min(elapsedOf(props.thread.id) - props.step.at, props.step.took || Infinity)))
const busy = computed(() => props.step.state === 'running')
const line = 'flex min-h-7 w-full items-center gap-2.5 px-4 text-left outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11 max-md:gap-2 max-md:px-3'
const at = 'data w-9 shrink-0 text-right text-muted-foreground'
</script>

<template>
  <div v-if="step.kind === 'say'" class="flex items-start gap-2.5 px-4 py-1.5 max-md:gap-2 max-md:px-3" :data-step="step.id">
    <span :class="at">{{ span(step.at) }}</span><RoleMark :agent="thread.agent" class="mt-px size-4.5" /><p class="flex-1 text-sm leading-5">{{ step.arg }}</p>
  </div>

  <Reasoning v-else-if="step.kind === 'think'" v-model:open="open" :default-open="false" class="mb-0" :data-step="step.id">
    <CollapsibleTrigger :class="line">
      <span :class="at">{{ span(step.at) }}</span><span v-if="busy" class="inline-flex shrink-0 animate-spin" aria-hidden="true"><LoaderIcon :size="14" /></span><BrainIcon v-else class="size-3.5 shrink-0 text-muted-foreground" /><span class="flex-1 truncate text-[13px] text-muted-foreground">{{ step.arg }}</span><span class="data shrink-0 text-muted-foreground">{{ time }}</span><ChevronRightIcon :class="['size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90']" />
    </CollapsibleTrigger>
    <ReasoningContent :content="step.text ?? ''" class="mr-9 mb-3 ml-[4.75rem] border-l pl-3 max-md:mr-3 max-md:ml-14" />
  </Reasoning>

  <Tool v-else v-model:open="open" class="mb-0 rounded-none border-0" :data-step="step.id">
    <CollapsibleTrigger :class="[line, step.state === 'failed' && 'bg-bad/[0.07] hover:bg-bad/10']">
      <span :class="at">{{ span(step.at) }}</span>
      <component :is="stepIcon(step)" class="size-3.5 shrink-0 text-muted-foreground" />
      <span class="data flex-1 truncate"><span class="text-muted-foreground max-sm:hidden">{{ step.tool }}</span><span class="text-foreground sm:ml-2.5">{{ step.arg }}</span></span>
      <span class="data flex shrink-0 items-center gap-1.5">
        <template v-if="step.state === 'running'"><span class="inline-flex animate-spin" aria-hidden="true"><LoaderIcon :size="12" /></span><span>{{ progressOf(thread.id) || 'running' }}</span></template>
        <template v-else-if="step.state === 'stopped'"><SquareIcon class="size-3 text-muted-foreground" /><span>{{ step.note }}</span></template>
        <template v-else-if="step.add !== undefined"><span class="text-ok">+{{ step.add }}</span><span v-if="step.del || step.tool === 'edit'" class="text-muted-foreground">-{{ step.del }}</span></template>
        <template v-else-if="step.exit !== undefined || step.state === 'failed'"><XIcon v-if="step.state === 'failed'" class="size-3 text-bad" /><CheckIcon v-else class="size-3 text-ok" /><span :class="step.state === 'failed' ? 'text-bad' : 'text-foreground'">{{ step.note }}</span></template>
        <span v-else class="text-muted-foreground">{{ step.note }}</span>
      </span>
      <span class="data w-12 shrink-0 text-right text-muted-foreground max-sm:hidden">{{ time }}</span>
      <ChevronRightIcon :class="['size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90']" />
    </CollapsibleTrigger>
    <p v-if="step.cause" class="bg-bad/[0.07] pr-9 pb-2 pl-[4.75rem] text-[13px] leading-5 max-md:pr-3 max-md:pl-14">{{ step.cause }} <span v-if="step.fixedBy" class="text-muted-foreground">Fixed in <span class="data">{{ step.fixedBy }}</span>, then run again.</span></p>
    <ToolContent class="animate-none!"><div class="px-3 pt-1 pb-3"><StepBody :step="step" :thread="thread" :short="short" /></div></ToolContent>
  </Tool>
</template>
