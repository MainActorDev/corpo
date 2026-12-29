<script setup lang="ts">
import type { ThreadId } from '../shared/story'
import { MessagesSquareIcon } from '@lucide/vue'
import { Badge } from '@repo/shadcn-vue/components/ui/badge'
import { computed } from 'vue'
import { QueueItem, QueueSection, QueueSectionContent, QueueSectionLabel, QueueSectionTrigger } from '../elements/queue'
import AgentAvatar from '../shared/AgentAvatar.vue'
import StatusLabel from '../shared/StatusLabel.vue'
import { agents, needsYou, threadList, ui } from '../shared/story'
import ThemeButton from '../shared/ThemeButton.vue'

defineProps<{ showCurrent: boolean }>()
const emit = defineEmits<{ go: [id: ThreadId | null] }>()

const groups = computed(() => [
  { label: 'Needs you', list: needsYou.value },
  { label: 'Working', list: threadList.filter(t => t.status === 'working') },
  { label: 'Waiting its turn', list: threadList.filter(t => t.status === 'waiting') },
  { label: 'Done', list: threadList.filter(t => t.status === 'done') },
].filter(g => g.list.length))
const focus = 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
</script>

<template>
  <nav class="flex h-full flex-col bg-muted/40" aria-label="Threads">
    <header class="flex h-14 shrink-0 items-center justify-between gap-2 pr-3 pl-5">
      <h1 class="truncate font-semibold text-sm">Steward landing page</h1>
      <ThemeButton />
    </header>
    <div class="flex-1 overflow-y-auto px-2 pb-4">
      <button
        type="button" data-row="chat" :aria-current="(showCurrent && !ui.thread) || undefined"
        :class="['flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left font-medium text-sm transition-colors hover:bg-accent', focus, showCurrent && !ui.thread && 'bg-accent']"
        @click="emit('go', null)"
      >
        <span class="flex w-6 justify-center"><MessagesSquareIcon class="size-4 text-muted-foreground" /></span>Project chat
      </button>
      <QueueSection v-for="g in groups" :key="g.label" class="mt-4" :data-group="g.label">
        <QueueSectionTrigger :class="['justify-start gap-2 px-2.5 py-1 text-xs', focus, g.label === 'Needs you' && 'font-semibold text-foreground']">
          <QueueSectionLabel :label="g.label" class="flex-row-reverse gap-1" />
          <Badge v-if="g.label === 'Needs you'" class="h-4.5 min-w-4.5 px-1 tabular-nums">{{ g.list.length }}</Badge>
        </QueueSectionTrigger>
        <QueueSectionContent>
          <ul class="mt-1 space-y-0.5">
            <QueueItem v-for="t in g.list" :key="t.id" class="p-0 hover:bg-transparent">
              <button
                type="button" :data-row="t.id" :aria-current="(showCurrent && ui.thread === t.id) || undefined"
                :class="['flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent', focus, showCurrent && ui.thread === t.id && 'bg-accent']"
                @click="emit('go', t.id)"
              >
                <AgentAvatar :agent="t.agent" class="size-6 [&>span]:text-[0.5625rem]" />
                <span class="flex-1">
                  <span :class="['block truncate', g.label === 'Needs you' && 'font-medium']">{{ t.title }}</span>
                  <StatusLabel v-if="t.ask && g.label === 'Needs you' || t.status === 'working'" ask :thread="t" class="mt-0.5" />
                  <span v-else class="mt-0.5 block truncate text-muted-foreground text-xs">{{ agents[t.agent].name }}</span>
                </span>
              </button>
            </QueueItem>
          </ul>
        </QueueSectionContent>
      </QueueSection>
    </div>
  </nav>
</template>
