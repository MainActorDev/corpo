<script setup lang="ts">
import type { AgentId, DocId, ThreadId } from './story'
import { MessageSquareTextIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Progress } from '@repo/shadcn-vue/components/ui/progress'
import { computed, nextTick, ref, watch } from 'vue'
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from '../elements/conversation'
import { Message, MessageContent, MessageResponse } from '../elements/message'
import AgentAvatar from './AgentAvatar.vue'
import Composer from './Composer.vue'
import DirectionArt from './DirectionArt.vue'
import DocRow from './DocRow.vue'
import LimitCard from './LimitCard.vue'
import RichText from './RichText.vue'
import StatusLabel from './StatusLabel.vue'
import { agents, docs, sent, threads, ui } from './story'

const emit = defineEmits<{ thread: [id: ThreadId], doc: [thread: ThreadId, doc: DocId] }>()

const box = ref<InstanceType<typeof Conversation> | null>(null)
const mine = computed(() => sent[ui.project]!)
watch(() => mine.value.length, () => nextTick(() => box.value?.scrollToBottom()))

const posts: { agent: AgentId, threads: ThreadId[] }[] = [
  { agent: 'researcher', threads: ['compare'] },
  { agent: 'pm', threads: ['brief', 'post'] },
  { agent: 'designer', threads: ['design'] },
  { agent: 'researcher', threads: ['examples'] },
]
const isLanding = computed(() => ui.project === 'landing')
</script>

<template>
  <div class="flex h-full flex-col">
    <Conversation :key="ui.project" ref="box" aria-label="Project chat" :initial="isLanding ? 'bottom' : 'top'">
      <ConversationEmptyState v-if="!isLanding && !mine.length" class="min-h-96" title="Nothing here yet" description="Say what you need. The Coordinator opens the threads.">
        <template #icon><MessageSquareTextIcon class="size-6" /></template>
      </ConversationEmptyState>
      <ConversationContent v-else class="mx-auto w-full max-w-2xl gap-6 px-5 py-6">
        <template v-if="isLanding">
          <Message from="user">
            <MessageContent>We need a landing page for Steward. Check similar tools first.</MessageContent>
          </Message>
          <Message from="assistant" class="max-w-full gap-3">
            <AgentAvatar agent="coordinator" />
            <MessageContent class="gap-0.5">
              <span class="font-semibold">Coordinator</span>
              <MessageResponse>I opened five threads.</MessageResponse>
            </MessageContent>
          </Message>

          <Message v-for="p in posts" :key="p.threads[0]" from="assistant" class="max-w-full gap-3">
            <AgentAvatar :agent="p.agent" />
            <MessageContent class="w-full flex-1 gap-1 overflow-visible">
              <span class="font-semibold">{{ agents[p.agent].name }}</span>
              <div v-for="id in p.threads" :key="id">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <button
                    type="button" :data-thread="id" :aria-current="ui.thread === id || undefined"
                    :class="['rounded-sm text-left outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50', threads[id].status === 'waiting' ? 'text-muted-foreground' : 'text-primary']"
                    @click="emit('thread', id)"
                  >
                    {{ threads[id].title }}
                  </button>
                  <StatusLabel :thread="threads[id]" />
                </div>

                <DocRow v-if="id === 'compare'" doc="comparison" sub="3 sources" class="mt-2" @open="emit('doc', id, 'comparison')" />

                <Progress
                  v-else-if="threads[id].status === 'working'" class="mt-2 mb-1 h-1" aria-label="Time used"
                  :model-value="threads[id].used / threads[id].limit * 100"
                />

                <template v-if="id === 'design' && threads.design.status !== 'working'">
                  <div class="mt-2 grid grid-cols-2 gap-4">
                    <button
                      v-for="d in (['a', 'b'] as const)" v-show="threads.design.status === 'needs' || ui.picked === d.toUpperCase()" :key="d"
                      type="button" :aria-label="`Preview direction ${d.toUpperCase()}`"
                      class="group/thumb text-left outline-none"
                      @click="emit('doc', id, `direction-${d}`)"
                    >
                      <span class="block overflow-hidden rounded-md ring-1 ring-border transition-shadow group-hover/thumb:shadow-md group-focus-visible/thumb:ring-[3px] group-focus-visible/thumb:ring-ring"><DirectionArt :dir="d" /></span>
                      <span class="mt-1.5 block text-xs">{{ docs[`direction-${d}`].title }}</span>
                    </button>
                  </div>
                  <Button v-if="threads.design.status === 'needs'" size="sm" class="mt-3" @click="emit('thread', id)">Choose a direction</Button>
                </template>

                <LimitCard v-if="id === 'examples'" class="mt-2" />
                <DocRow v-if="id === 'examples' && threads.examples.status === 'done'" doc="examples" sub="3 found" class="mt-2" @open="emit('doc', id, 'examples')" />
              </div>
            </MessageContent>
          </Message>
        </template>

        <Message v-for="(m, i) in mine" :key="i" from="user">
          <MessageContent><RichText :text="m" /></MessageContent>
        </Message>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-4 left-auto translate-x-0" /></template>
    </Conversation>
    <div class="mx-auto w-full max-w-2xl shrink-0 px-5 pb-4">
      <Composer :key="ui.project" :thread="null" placeholder="Message the project" />
    </div>
  </div>
</template>
