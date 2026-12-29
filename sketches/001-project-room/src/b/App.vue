<script setup lang="ts">
import type { DocId, ThreadId } from '../shared/story'
import { ArrowLeftIcon, PanelRightIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { useMediaQuery } from '@vueuse/core'
import { computed, nextTick, ref } from 'vue'
import AgentAvatar from '../shared/AgentAvatar.vue'
import DocView from '../shared/DocView.vue'
import ProjectStream from '../shared/ProjectStream.vue'
import StatusLabel from '../shared/StatusLabel.vue'
import { agents, openThread, threads, ui } from '../shared/story'
import ThreadTalk from '../shared/ThreadTalk.vue'
import ContextPane from './ContextPane.vue'
import ThreadList from './ThreadList.vue'

const roomForList = useMediaQuery('(min-width: 720px)')
const roomForResult = useMediaQuery('(min-width: 1100px)')
const atList = ref(false)
const sheet = ref(false)
const heading = ref<HTMLElement | null>(null)
openThread('design')

const thread = computed(() => ui.thread ? threads[ui.thread] : null)
/** The result that belongs to the open thread, or null while there is only context to show. */
const own = computed<DocId | null>(() => {
  switch (thread.value?.id) {
    case 'compare': return 'comparison'
    case 'examples': return 'examples'
    case 'design': return ui.picked === 'neither' ? null : ui.picked === 'B' ? 'direction-b' : 'direction-a'
    default: return null
  }
})
const doc = computed(() => ui.doc ?? own.value)
const closable = computed(() => !!ui.doc && !own.value)

function go(id: ThreadId | null, d: DocId | null = null) {
  openThread(id, d)
  atList.value = false
  sheet.value = !!d && !roomForResult.value
}
function show(d: DocId) {
  ui.doc = d
  sheet.value = !roomForResult.value
}
const focusHeading = () => nextTick(() => heading.value?.focus())
</script>

<template>
  <div class="flex h-dvh overflow-hidden">
    <aside v-if="roomForList || atList" :class="roomForList ? 'w-72 shrink-0 border-r lg:w-[19.25rem]' : 'w-full'">
      <ThreadList :show-current="roomForList" @go="go" />
    </aside>

    <main v-if="roomForList || !atList" class="flex flex-1 flex-col">
      <header class="flex h-14 shrink-0 items-center gap-3 border-b px-5">
        <Button v-if="!roomForList" variant="ghost" size="icon-sm" class="-ml-2" aria-label="All threads" @click="atList = true">
          <ArrowLeftIcon />
        </Button>
        <template v-if="thread">
          <AgentAvatar :agent="thread.agent" />
          <div class="flex-1">
            <h2 ref="heading" tabindex="-1" class="truncate font-semibold text-sm outline-none">{{ thread.title }}</h2>
            <p class="flex items-center gap-3 text-muted-foreground text-xs">
              <span class="hidden truncate sm:block">{{ agents[thread.agent].name }}, {{ agents[thread.agent].dept }}</span>
              <StatusLabel :thread="thread" />
            </p>
          </div>
          <Button v-if="!roomForResult" variant="outline" size="sm" @click="sheet = true">
            <PanelRightIcon />{{ own ? 'Result' : 'Details' }}
          </Button>
        </template>
        <h2 v-else class="font-semibold text-sm">Project chat</h2>
      </header>
      <ThreadTalk v-if="thread" :thread="thread" class="min-h-0 flex-1" @doc="show" @decided="focusHeading" />
      <ProjectStream v-else class="min-h-0 flex-1" @thread="id => go(id)" @doc="(t, d) => go(t, d)" />
    </main>

    <aside v-if="roomForResult && thread" class="w-[25rem] shrink-0 border-l min-[1360px]:w-[28rem]" aria-label="Result">
      <DocView v-if="doc" :doc="doc" :closable="closable" @show="show" @close="ui.doc = null" />
      <ContextPane v-else @doc="show" @go="id => go(id)" />
    </aside>
    <Sheet v-if="!roomForResult && thread" v-model:open="sheet">
      <SheetContent side="right" class="w-full gap-0 sm:max-w-md">
        <SheetTitle class="sr-only">Result</SheetTitle>
        <SheetDescription class="sr-only">What this thread made or received</SheetDescription>
        <DocView v-if="doc" :doc="doc" class="[&>div:first-child]:pr-12" @show="show" />
        <ContextPane v-else @doc="show" @go="id => go(id)" />
      </SheetContent>
    </Sheet>
  </div>
</template>
