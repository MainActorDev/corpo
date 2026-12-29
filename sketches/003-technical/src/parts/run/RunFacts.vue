<script setup lang="ts">
import type { Thread } from '../../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { Context, ContextContent, ContextContentBody, ContextContentHeader, ContextRow, ContextTrigger } from '../../elements/context'
import { count, doing, factsOf, giveTime, model, resume, span, stop } from '../../state'
import RunIds from './RunIds.vue'
import StepNow from './StepNow.vue'

/** The run at a glance. First what it is doing and the time against its limit, then the counts, quieter. */
const props = defineProps<{ thread: Thread, ids?: boolean }>()
const f = computed(() => factsOf(props.thread.id))
const said = computed(() => ({ working: doing(props.thread), needs: 'Waits for your pick', stopped: 'Stopped at its time limit', halted: 'Stopped by you', done: 'Finished', waiting: 'Not started' })[props.thread.status])
</script>

<template>
  <div class="shrink-0 border-b" data-facts>
    <div class="flex items-center gap-x-5 gap-y-2 px-4 pt-3 pb-2.5 max-md:flex-wrap max-md:px-3">
      <div class="flex-1 max-md:basis-full"><p class="truncate font-medium text-[15px] leading-5" data-doing>{{ said }}</p><StepNow v-if="thread.status === 'working' || thread.status === 'halted' || thread.status === 'stopped'" bare :thread="thread.id" class="mt-0.5" /></div>
      <p class="shrink-0 md:text-right"><span class="sr-only">Time used </span><span class="data block font-medium text-lg! leading-5!" data-elapsed>{{ span(f.seconds) }}</span><span class="data mt-0.5 block text-muted-foreground">limit {{ span(thread.limit * 60) }}</span></p>
      <span v-if="thread.status === 'working'" class="flex shrink-0 items-center gap-1.5 max-md:ml-auto"><Button size="sm" variant="outline" @click="giveTime(thread)">Add 10 min</Button><Button size="sm" variant="outline" @click="stop(thread)">Stop</Button></span>
      <Button v-else-if="thread.status === 'halted'" size="sm" class="max-md:ml-auto" @click="resume(thread)">Continue</Button>
    </div>
    <div class="data flex flex-wrap items-center gap-x-4 px-4 pb-2 text-muted-foreground max-md:px-3">
      <RunIds :thread="thread" :class="!ids && 'md:hidden'" />
      <span>{{ count(f.input) }} tokens in</span><span>{{ count(f.output) }} out</span>
      <Context :used-tokens="f.context" :max-tokens="model.context" :model-id="model.id">
        <ContextTrigger><button type="button" class="tap rounded-sm underline decoration-foreground/25 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" data-context>{{ (f.context / model.context * 100).toFixed(0) }}% of {{ model.context / 1000 }}k context</button></ContextTrigger>
        <ContextContent class="w-64"><ContextContentHeader /><ContextContentBody class="space-y-1.5"><ContextRow label="Context now" :tokens="f.context" /><ContextRow label="In, all calls" :tokens="f.input" /><ContextRow label="of that from cache" :tokens="f.cached" /><ContextRow label="Out, all calls" :tokens="f.output" /></ContextContentBody></ContextContent>
      </Context>
      <span>{{ f.calls }} tool calls<span v-if="f.failed" class="text-bad">, {{ f.failed }} failed</span></span>
    </div>
  </div>
</template>
