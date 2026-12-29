<script setup lang="ts">
import type { AgentId, DocId, Item, Thread } from './story'
import { ArrowDownLeftIcon, CheckIcon, ChevronDownIcon, CircleIcon, ClockIcon, ListChecksIcon, SearchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref, watch } from 'vue'
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from '../elements/conversation'
import { LoaderIcon } from '../elements/loader'
import { Message, MessageContent, MessageResponse } from '../elements/message'
import { Shimmer } from '../elements/shimmer'
import { Source, Sources, SourcesContent, SourcesTrigger } from '../elements/sources'
import { Task, TaskContent, TaskItem, TaskTrigger } from '../elements/task'
import { Tool, ToolContent, ToolHeader } from '../elements/tool'
import AgentAvatar from './AgentAvatar.vue'
import Composer from './Composer.vue'
import DocRow from './DocRow.vue'
import LimitCard from './LimitCard.vue'
import PickCard from './PickCard.vue'
import RichText from './RichText.vue'
import { agents, openThread } from './story'

const props = defineProps<{ thread: Thread }>()
const emit = defineEmits<{ doc: [doc: DocId], decided: [] }>()

const box = ref<InstanceType<typeof Conversation> | null>(null)
watch(() => props.thread.items.length, () => nextTick(() => box.value?.scrollToBottom()))

const speaker = (it: Item): AgentId => ('by' in it && it.by) || props.thread.agent
/** Show the name only when the speaker changes. */
const named = computed(() => props.thread.items.map((it, i, all) => {
  if (it.kind !== 'say')
    return false
  const before = all.slice(0, i).reverse().find(p => p.kind === 'say' || p.kind === 'you')
  return !before || before.kind === 'you' || speaker(before) !== speaker(it)
}))
const sources = [
  ['Mastra', 'https://mastra.ai'],
  ['LangGraph', 'https://www.langchain.com/langgraph'],
  ['Langfuse', 'https://langfuse.com'],
] as const
const stepDone = (it: { text: string, lines: string[] }, i: number) => i < Number.parseInt(it.text)
</script>

<template>
  <div class="flex h-full flex-col">
    <Conversation :key="thread.id" ref="box" :aria-label="thread.title" initial="top">
      <ConversationEmptyState v-if="thread.status === 'waiting' && thread.items.length === 1" class="min-h-80" title="Waiting its turn">
        <ClockIcon class="size-6 text-muted-foreground" />
        <div class="space-y-1">
          <h3 class="font-medium text-sm">Waiting its turn</h3>
          <p class="text-muted-foreground text-sm">Starts when the page brief is done.</p>
        </div>
        <Button variant="outline" size="sm" @click="openThread('brief')">Open the brief</Button>
      </ConversationEmptyState>
      <ConversationContent v-else class="mx-auto w-full max-w-3xl gap-5 px-5 py-6">
        <template v-for="(it, i) in thread.items" :key="i">
          <Message v-if="it.kind === 'you'" from="user">
            <MessageContent><RichText :text="it.text" /></MessageContent>
          </Message>

          <Message v-else-if="it.kind === 'say'" from="assistant" class="max-w-full gap-3">
            <AgentAvatar v-if="named[i]" :agent="speaker(it)" />
            <span v-else class="w-8 shrink-0" />
            <MessageContent class="gap-0.5">
              <span v-if="named[i]" class="font-semibold">{{ agents[speaker(it)].name }}</span>
              <MessageResponse>{{ it.text }}</MessageResponse>
            </MessageContent>
          </Message>

          <div v-else-if="it.kind === 'handoff'" data-handoff>
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-lg bg-primary/10 px-3 py-3 text-left text-sm outline-none transition-colors hover:bg-primary/15 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              @click="emit('doc', it.doc)"
            >
              <ArrowDownLeftIcon class="size-4 shrink-0 text-primary" />
              <span class="flex-1 font-medium">{{ it.text }}</span>
              <span class="text-primary">Open</span>
            </button>
          </div>

          <Task v-else-if="it.kind === 'steps'" :default-open="thread.status === 'working'">
            <div class="ml-11">
              <TaskTrigger :title="it.text">
                <button type="button" class="flex items-center gap-2 rounded-sm text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <ListChecksIcon class="size-4" />
                  <span>{{ it.text }}</span>
                  <ChevronDownIcon class="size-4 transition-transform group-data-[state=open]:rotate-180" />
                </button>
              </TaskTrigger>
              <TaskContent>
                <TaskItem v-for="(line, n) in it.lines" :key="line" class="flex items-center gap-2">
                  <CheckIcon v-if="stepDone(it, n)" class="size-3.5 text-green-600 dark:text-green-400" aria-label="Done" />
                  <span v-else-if="n === Number.parseInt(it.text)" class="inline-flex animate-spin text-blue-600 dark:text-blue-400"><LoaderIcon :size="14" /></span>
                  <CircleIcon v-else class="size-3.5" aria-label="Not done" />
                  {{ line }}
                </TaskItem>
              </TaskContent>
            </div>
          </Task>

          <div v-else-if="it.kind === 'tool'" class="pl-11">
            <Tool class="mb-0 max-w-md">
              <ToolHeader type="dynamic-tool" state="output-available" tool-name="web-search" :title="it.text" class="rounded-md px-3 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
              <ToolContent>
                <ul class="space-y-2 border-t p-3 text-muted-foreground text-sm">
                  <li v-for="line in it.lines" :key="line" class="flex items-center gap-2"><SearchIcon class="size-3.5" />{{ line }}</li>
                </ul>
              </ToolContent>
            </Tool>
          </div>

          <div v-else-if="it.kind === 'doc'" class="space-y-3 pl-11">
            <DocRow class="max-w-md" :doc="it.doc" @open="emit('doc', it.doc)" />
            <Sources v-if="it.sources" class="mb-0">
              <SourcesTrigger :count="sources.length" class="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
              <SourcesContent>
                <Source v-for="[title, href] in sources" :key="href" :title="title" :href="href" />
              </SourcesContent>
            </Sources>
          </div>

          <p v-else-if="it.kind === 'note'" class="flex items-center gap-3 text-muted-foreground text-xs before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            {{ it.text }}
          </p>

          <div v-else-if="it.kind === 'live' && thread.status === 'working'" class="flex items-center gap-3">
            <AgentAvatar :agent="thread.agent" />
            <Shimmer as="span" class="text-sm">{{ it.text }}</Shimmer>
          </div>

          <div v-else-if="it.kind === 'pick'" class="sm:pl-11">
            <PickCard @doc="d => emit('doc', d)" @decided="emit('decided')" />
          </div>
          <div v-else-if="it.kind === 'limit' && thread.status === 'stopped'" class="sm:pl-11">
            <LimitCard @decided="emit('decided')" />
          </div>
        </template>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-4 left-auto translate-x-0" /></template>
    </Conversation>
    <div class="mx-auto w-full max-w-3xl shrink-0 px-5 pb-4">
      <Composer :key="thread.id" :thread="thread.id" :placeholder="`Reply to ${agents[thread.agent].name}`" />
    </div>
  </div>
</template>
