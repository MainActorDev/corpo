<script setup lang="ts">
import { XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref } from 'vue'
import AgentAvatar from '../shared/AgentAvatar.vue'
import DocView from '../shared/DocView.vue'
import StatusLabel from '../shared/StatusLabel.vue'
import { agents, openThread, threads, ui } from '../shared/story'
import ThreadTalk from '../shared/ThreadTalk.vue'

const thread = computed(() => threads[ui.thread!])
const heading = ref<HTMLElement | null>(null)
const focusHeading = () => nextTick(() => heading.value?.focus())
</script>

<template>
  <DocView v-if="ui.doc" :doc="ui.doc" back closable @back="ui.doc = null" @show="d => ui.doc = d" @close="openThread(null)" />
  <section v-else class="flex h-full flex-col" :aria-label="thread.title" data-panel>
    <header class="flex h-14 shrink-0 items-center gap-3 border-b pr-3 pl-5">
      <AgentAvatar :agent="thread.agent" />
      <div class="flex-1">
        <h2 ref="heading" tabindex="-1" class="truncate font-semibold text-sm outline-none">{{ thread.title }}</h2>
        <p class="flex items-center gap-3 text-muted-foreground text-xs">
          <span class="hidden truncate sm:block">{{ agents[thread.agent].name }}, {{ agents[thread.agent].dept }}</span>
          <StatusLabel :thread="thread" />
        </p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Close thread" @click="openThread(null)"><XIcon /></Button>
    </header>
    <ThreadTalk :thread="thread" class="min-h-0 flex-1" @doc="d => ui.doc = d" @decided="focusHeading" />
  </section>
</template>
