<script setup lang="ts">
import type { AgentId, DocId, Item, Thread } from '../../state'
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, CircleIcon, ListChecksIcon, RotateCwIcon, SearchIcon, SquareIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Confirmation } from '../../elements/confirmation'
import { Conversation, ConversationContent, ConversationScrollButton } from '../../elements/conversation'
import { LoaderIcon } from '../../elements/loader'
import { Shimmer } from '../../elements/shimmer'
import { Source, Sources, SourcesContent, SourcesTrigger } from '../../elements/sources'
import { Task, TaskContent, TaskItem, TaskTrigger } from '../../elements/task'
import { Tool, ToolContent, ToolHeader } from '../../elements/tool'
import AgentMessage from '../../parts/AgentMessage.vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import Composer from '../../parts/Composer.vue'
import DecisionCard from '../../parts/DecisionCard.vue'
import LiveWork from '../../parts/LiveWork.vue'
import NeedsTime from '../../parts/NeedsTime.vue'
import Preview from '../../parts/Preview.vue'
import YouMessage from '../../parts/YouMessage.vue'
import Rule from '../../parts/Rule.vue'
import { agents, docs, doing, giveTime, resume, stop, threads } from '../../state'

const props = defineProps<{ project: string, thread: Thread }>()
const emit = defineEmits<{ doc: [doc: DocId], decided: [] }>()
const router = useRouter()

const box = ref<InstanceType<typeof Conversation> | null>(null)
watch(() => props.thread.items.length, () => nextTick(() => box.value?.scrollToBottom()))

const speaker = (it: Item): AgentId => ('by' in it && it.by) || props.thread.agent
/** The name shows only when the speaker changes. */
const quiet = computed(() => props.thread.items.map((it, i, all) => {
  const before = all.slice(0, i).findLast(p => p.kind === 'say' || p.kind === 'you')
  return it.kind === 'say' && before?.kind === 'say' && speaker(before) === speaker(it)
}))
/** The task and what led up to the first answer fold into one strip, so the answer comes first. */
const intro = computed(() => {
  const all = props.thread.items
  const early = (it: Item) => (it.kind === 'say' && it.by === 'coordinator') || it.kind === 'handoff' || it.kind === 'note' || it.kind === 'tool' || (it.kind === 'steps' && it.at >= it.lines.length)
  const n = all.findIndex(it => !early(it))
  return n > 0 && all[0]?.kind === 'say' && all[0].by === 'coordinator' ? all.slice(0, n) : []
})
const task = computed(() => intro.value[0] as Extract<Item, { kind: 'say' }> | undefined)
const lists = computed(() => intro.value.flatMap(it => it.kind === 'steps' ? [{ id: 'steps', label: `${it.lines.length} of ${it.lines.length} steps done`, lines: it.lines }] : it.kind === 'tool' ? [{ id: 'tool', label: `${it.lines.length} web searches`, lines: it.lines }] : []))
const unfolded = ref('')
const sources = [['Mastra', 'https://mastra.ai'], ['LangGraph', 'https://www.langchain.com/langgraph'], ['Langfuse', 'https://langfuse.com']] as const
const focus = 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
</script>

<template>
  <div class="flex h-full flex-col">
    <Conversation ref="box" :aria-label="thread.title" :initial="thread.status === 'done' || thread.status === 'waiting' ? 'top' : 'bottom'">
      <div v-if="thread.status === 'waiting' && !thread.items.length" class="flex min-h-96 flex-col items-center justify-center gap-5 px-8 text-center">
        <AgentPortrait :agent="thread.agent" class="size-20" />
        <div><h3 class="font-semibold">Waiting its turn</h3><p class="mt-1 text-muted-foreground text-sm">{{ thread.waitsFor }}</p></div>
        <Button v-for="id in thread.after?.filter(a => threads[a].status !== 'done').slice(0, 1)" :key="id" variant="outline" size="sm" @click="router.push(`/projects/${project}/${id}`)">Open {{ id === 'brief' ? 'the brief' : 'the designs' }}</Button>
      </div>
      <ConversationContent v-else class="mx-auto w-full max-w-2xl gap-6 px-5 py-5">
        <section v-if="task" class="rounded-xl bg-muted p-3.5 text-sm" data-name="Task">
          <p class="text-muted-foreground text-xs">Task, {{ task.time }}</p>
          <p class="mt-0.5 font-medium">{{ task.text }}</p>
          <div v-if="intro.length > 1" class="mt-3 flex flex-wrap items-center gap-2">
            <template v-for="(it, i) in intro" :key="i">
              <button v-if="it.kind === 'handoff'" type="button" data-handoff :data-to="`/projects/${project}/${thread.id}?doc=${it.doc}`" :class="['tap flex h-11 items-center gap-2.5 rounded-lg bg-background pr-3 pl-1 text-left shadow-xs ring-1 ring-border transition-shadow hover:shadow-md', focus]" @click="emit('doc', it.doc)">
                <Preview flat :doc="it.doc" class="h-9 w-13 shrink-0 rounded-md" /><span><span class="block font-medium leading-tight">{{ docs[it.doc].title }}</span><span class="block text-muted-foreground text-xs">From the {{ agents[it.from].name }}</span></span>
              </button>
              <span v-else-if="it.kind === 'note'" class="flex h-11 items-center gap-1.5 px-1 text-muted-foreground text-xs"><RotateCwIcon class="size-3.5" />{{ it.text }}</span>
            </template>
            <button v-for="l in lists" :key="l.id" type="button" :aria-expanded="unfolded === l.id" :class="['tap flex h-11 items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground transition-colors hover:text-foreground', focus]" @click="unfolded = unfolded === l.id ? '' : l.id"><component :is="l.id === 'steps' ? ListChecksIcon : SearchIcon" class="size-4" />{{ l.label }}<ChevronDownIcon :class="['size-4 transition-transform', unfolded === l.id && 'rotate-180']" /></button>
          </div>
          <template v-for="l in lists" :key="l.id"><ul v-if="unfolded === l.id" class="mt-3 space-y-2 border-t pt-3 text-muted-foreground"><li v-for="line in l.lines" :key="line" class="flex items-center gap-2"><component :is="l.id === 'steps' ? CheckIcon : SearchIcon" class="size-3.5" />{{ line }}</li></ul></template>
        </section>
        <template v-for="(it, i) in thread.items" :key="i">
          <template v-if="i < (task ? intro.length : 0)" />
          <YouMessage v-else-if="it.kind === 'you'" :text="it.text" :files="it.files" :pending="it.pending" />
          <AgentMessage v-else-if="it.kind === 'say'" :by="speaker(it)" :time="it.time" :text="it.text" :stream="it.stream" :quiet="quiet[i]" />

          <button v-else-if="it.kind === 'handoff'" type="button" data-handoff :class="['group/hand flex w-full items-center gap-3 rounded-xl bg-muted p-2 text-left text-sm transition-shadow hover:shadow-md', focus]" @click="emit('doc', it.doc)">
            <Preview flat :doc="it.doc" class="w-24 shrink-0 rounded-md" />
            <span class="flex-1"><span class="flex items-center gap-1.5"><AgentPortrait :agent="it.from" class="size-6" /><ArrowRightIcon class="size-3.5 text-muted-foreground" /><AgentPortrait :agent="thread.agent" class="size-6" /></span>
              <span class="mt-1.5 block truncate font-medium">{{ docs[it.doc].title }}</span><span class="block truncate text-muted-foreground text-xs">Received from {{ agents[it.from].name }}</span></span>
          </button>

          <Task v-else-if="it.kind === 'steps'" :default-open="thread.status === 'working'">
            <div class="pl-13 md:pl-14">
              <TaskTrigger title="Steps">
                <button type="button" :class="['tap flex items-center gap-2 rounded-sm text-muted-foreground text-sm transition-colors hover:text-foreground', focus]">
                  <ListChecksIcon class="size-4" /><span>{{ Math.min(it.at, it.lines.length) }} of {{ it.lines.length }} steps done</span><ChevronDownIcon class="size-4 transition-transform group-data-[state=open]:rotate-180" />
                </button>
              </TaskTrigger>
              <TaskContent>
                <TaskItem v-for="(line, n) in it.lines" :key="line" :class="['flex items-center gap-2', n === it.at && 'text-foreground']">
                  <CheckIcon v-if="n < it.at" class="size-3.5 text-green-600 dark:text-green-400" aria-label="Done" />
                  <span v-else-if="n === it.at && thread.status === 'working'" class="inline-flex animate-spin"><LoaderIcon :size="14" /></span>
                  <CircleIcon v-else class="size-3.5 opacity-50" aria-label="Not done" />{{ line }}
                </TaskItem>
              </TaskContent>
            </div>
          </Task>

          <div v-else-if="it.kind === 'tool'" class="pl-13 md:pl-14">
            <Tool class="mb-0">
              <ToolHeader type="dynamic-tool" state="output-available" tool-name="web-search" :title="it.name" :class="['rounded-md px-3 py-2 max-md:min-h-11', focus]" />
              <ToolContent><ul class="space-y-2 border-t p-3 text-muted-foreground text-sm"><li v-for="line in it.lines" :key="line" class="flex items-center gap-2"><SearchIcon class="size-3.5" />{{ line }}</li></ul></ToolContent>
            </Tool>
          </div>

          <div v-else-if="it.kind === 'doc'" class="space-y-3">
            <Preview :doc="it.doc" :zoom="520" class="aspect-[4/3]" @open="emit('doc', it.doc)" />
            <Sources v-if="it.sources" class="mb-0 text-foreground"><SourcesTrigger :count="sources.length" :class="['tap rounded-sm', focus]" /><SourcesContent><Source v-for="[title, href] in sources" :key="href" :title="title" :href="href" class="tap" /></SourcesContent></Sources>
          </div>

          <Rule v-else-if="it.kind === 'note'">{{ it.text }}</Rule>
          <DecisionCard v-else-if="it.kind === 'decision'" @decided="emit('decided')" />
          <Confirmation v-else-if="it.kind === 'limit' && thread.status === 'stopped'" :approval="{ id: 'limit' }" state="approval-requested" role="group" aria-label="Time limit reached" class="block rounded-xl p-4 shadow-sm"><NeedsTime :thread="thread" plain strong @decided="emit('decided')" /></Confirmation>
        </template>
        <div v-if="thread.status === 'working'" class="overflow-hidden rounded-xl bg-muted p-1.5">
          <p class="px-2.5 pt-1 pb-2 text-sm"><Shimmer as="span">{{ doing(thread) }}</Shimmer></p>
          <LiveWork v-if="thread.id === 'brief' || thread.id === 'form'" :thread="thread" class="h-64 rounded-lg bg-card shadow-sm ring-1 ring-border" />
        </div>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-4 left-auto translate-x-0 shadow-md" /></template>
    </Conversation>
    <div :style="{ paddingRight: `${box?.gutter ?? 0}px` }">
      <div class="mx-auto w-full max-w-2xl px-5 pb-4">
        <div v-if="thread.status === 'working' || thread.status === 'halted'" class="flex items-center gap-1 pb-2 pl-1 text-muted-foreground text-xs" data-workbar>
          <span class="flex-1 tabular-nums">{{ thread.used }} min used, {{ thread.limit }} min limit</span>
          <template v-if="thread.status === 'working'"><Button size="sm" variant="ghost" @click="giveTime(thread)">Add 10 min</Button><Button size="sm" variant="outline" @click="stop(thread)"><SquareIcon class="size-3 fill-current" />Stop</Button></template>
          <Button v-else size="sm" @click="resume(thread)">Continue</Button>
        </div>
        <Composer :project="project" :thread="thread.id" :placeholder="`Reply to the ${agents[thread.agent].name}`" />
      </div>
    </div>
  </div>
</template>
