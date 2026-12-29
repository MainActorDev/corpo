<script setup lang="ts">
import type { DocId, Item, Step, Thread } from '../../state'
import { ArrowRightIcon } from '@lucide/vue'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Conversation, ConversationScrollButton } from '../../elements/conversation'
import AgentMessage from '../../parts/AgentMessage.vue'
import Composer from '../../parts/Composer.vue'
import DecisionCard from '../../parts/DecisionCard.vue'
import NeedsTime from '../../parts/NeedsTime.vue'
import Preview from '../../parts/Preview.vue'
import RoleMark from '../../parts/RoleMark.vue'
import FileRow from '../../parts/run/FileRow.vue'
import RunFacts from '../../parts/run/RunFacts.vue'
import RunTrace from '../../parts/run/RunTrace.vue'
import StepRow from '../../parts/run/StepRow.vue'
import Rule from '../../parts/Rule.vue'
import Segments from '../../parts/Segments.vue'
import YouMessage from '../../parts/YouMessage.vue'
import { phone } from '../../size'
import { agents, factsOf, paths, sizeOf, span, stepsFor } from '../../state'

/** A thread as the run behind it: what it does now, where the time went, every step, and how it ended. */
const props = defineProps<{ project: string, thread: Thread }>()
const emit = defineEmits<{ doc: [doc: DocId], decided: [] }>()
const box = ref<InstanceType<typeof Conversation> | null>(null)
const all = computed(() => stepsFor(props.thread.id))
const reads = ['search', 'open_page']
const has: Record<string, (s: Step) => boolean> = {
  all: () => true,
  think: s => s.kind === 'think',
  files: s => s.kind === 'tool' && s.tool !== 'bash' && !reads.includes(s.tool!),
  web: s => reads.includes(s.tool ?? ''),
  commands: s => s.tool === 'bash',
  failed: s => s.state === 'failed',
}
const labels = { all: 'All', think: 'Thinking', files: 'Files', web: 'Web', commands: 'Commands', failed: 'Failed' }
type Kind = keyof typeof labels
const amount = (k: string) => all.value.filter(has[k]!).length
const kinds = computed(() => (Object.keys(labels) as Kind[]).filter(k => amount(k)).map(k => [k, labels[k]] as const))
const kind = ref<Kind>('all')
const steps = computed(() => all.value.filter(has[kind.value]!))
const tools = computed(() => Math.round(factsOf(props.thread.id).tools))
/** Open and closed by hand. A running step is open until told otherwise. */
const opened = reactive<Record<string, boolean>>({})
const isOpen = (s: Step) => opened[s.id] ?? s.state === 'running'

const first = computed(() => props.thread.items[0])
const task = computed(() => first.value?.kind === 'say' || first.value?.kind === 'you' ? first.value : undefined)
const given = computed(() => props.thread.items.filter(i => i.kind === 'handoff') as Extract<Item, { kind: 'handoff' }>[])
/** What came out of the run. What the steps already show is left out. */
const later = computed(() => props.thread.items.filter(i => i !== task.value && !['handoff', 'steps', 'tool'].includes(i.kind) && !(i.kind === 'say' && all.value.some(s => s.kind === 'say' && s.arg === i.text))))

async function show(id: string) {
  kind.value = 'all'
  opened[id] = true
  box.value?.letGo()
  await nextTick()
  const row = box.value?.box?.querySelector<HTMLElement>(`[data-step=${id}]`)
  row?.scrollIntoView({ block: 'center' })
  row?.querySelector('button')?.focus({ preventScroll: true })
}
const toEnd = () => nextTick(() => box.value?.scrollToBottom())
watch([() => props.thread.items.length, () => all.value.length], toEnd)
</script>

<template>
  <div class="flex h-full flex-col">
    <RunFacts :thread="thread" class="max-md:hidden" />
    <RunTrace :thread="thread.id" class="border-b max-md:hidden" @show="show" />
    <Conversation ref="box" :aria-label="thread.title">
      <RunFacts :thread="thread" class="md:hidden" />
      <RunTrace :thread="thread.id" class="border-b md:hidden" @show="show" />
      <div class="sticky top-0 z-10 flex h-9 items-center border-b bg-background px-2.5 max-md:h-11 max-md:overflow-x-auto max-md:px-1">
        <Segments v-model="kind" label="Show steps" class="shrink-0" :options="kinds"><template #default="{ id }"><span :class="['data', id === 'failed' ? 'text-bad' : 'text-muted-foreground']">{{ amount(id) }}</span></template></Segments>
        <p class="data ml-auto flex shrink-0 items-center gap-3 pr-1.5 text-muted-foreground max-md:hidden" aria-label="Where the time went"><span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 bg-foreground/[0.14]" />model {{ span(factsOf(thread.id).seconds - tools) }}</span><span class="flex items-center gap-1.5"><span class="h-2.5 w-[3px] bg-foreground/55" />tools {{ span(tools) }}</span></p>
      </div>
      <div v-if="kind === 'all' && task" class="border-b px-4 py-2.5 max-md:px-3" data-name="Task">
        <p class="text-sm leading-5">{{ task.text }}</p>
        <p class="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground text-xs">
          <span v-if="!given.length">{{ task.kind === 'you' ? 'You' : agents.coordinator!.name }} asked at <span class="data">{{ task.time }}</span></span>
          <template v-for="g in given" :key="g.doc"><RoleMark :agent="g.from" class="size-4" /><ArrowRightIcon class="size-3" /><RoleMark :agent="thread.agent" class="size-4" /><span>{{ agents[g.from]!.name }} handed over</span><button type="button" class="data tap open text-foreground" data-handoff @click="emit('doc', g.doc)">{{ paths[g.doc] }}</button><span class="data">{{ sizeOf(g.doc).lines }} lines</span></template>
        </p>
      </div>
      <div class="divide-y divide-border/60 pb-2"><StepRow v-for="s in steps" :key="s.id" :step="s" :thread="thread" :open="isOpen(s)" @update:open="v => opened[s.id] = v" /></div>
      <div v-if="later.length" class="space-y-4 border-t bg-inset px-4 py-4 max-md:px-3" data-name="Outcome">
        <template v-for="(it, i) in later" :key="i">
          <YouMessage v-if="it.kind === 'you'" :text="it.text" :files="it.files" :pending="it.pending" />
          <AgentMessage v-else-if="it.kind === 'say'" :by="it.by ?? thread.agent" :time="it.time" :text="it.text" :stream="it.stream" />
          <Rule v-else-if="it.kind === 'note'">{{ it.text }}</Rule>
          <div v-else-if="it.kind === 'doc'" class="overflow-hidden rounded-md border bg-card"><Preview :doc="it.doc" :zoom="520" class="aspect-[2/1] rounded-none ring-0" @open="emit('doc', it.doc)" /><FileRow :doc="it.doc" :by="thread.agent" class="border-t" @open="emit('doc', it.doc)" /></div>
          <DecisionCard v-else-if="it.kind === 'decision'" @decided="emit('decided')" />
          <NeedsTime v-else-if="it.kind === 'limit' && thread.status === 'stopped'" :thread="thread" plain strong @decided="emit('decided')" />
        </template>
      </div>
      <template #overlay><ConversationScrollButton class="right-4 left-auto size-8 translate-x-0 rounded-md" /></template>
    </Conversation>
    <div class="shrink-0 border-t px-3 py-2.5"><Composer :project="project" :thread="thread.id" slim :label="`Reply to the ${agents[thread.agent]!.name}`" :placeholder="phone ? 'Reply' : `Reply to the ${agents[thread.agent]!.name}`" /></div>
  </div>
</template>
