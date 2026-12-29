<script setup lang="ts">
import type { DocId, ThreadId } from '../../state'
import { ArrowLeftIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Artifact, ArtifactActions, ArtifactContent, ArtifactDescription, ArtifactHeader, ArtifactTitle } from '../../elements/artifact'
import DocBody from '../../docs/DocBody.vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import ScaledPage from '../../parts/ScaledPage.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { agents, docs, threads } from '../../state'
import ThreadTalk from './ThreadTalk.vue'

const props = defineProps<{ project: string, thread: ThreadId, doc?: DocId, back?: boolean }>()
const router = useRouter()
const t = computed(() => threads[props.thread])
const isPage = computed(() => props.doc?.startsWith('direction'))
const heading = ref<HTMLElement | null>(null)
const show = (doc?: DocId) => router.push({ path: `/projects/${props.project}/${props.thread}`, query: doc ? { doc } : {} })
const close = () => router.push(`/projects/${props.project}`)
</script>

<template>
  <Artifact v-if="doc" class="h-full rounded-none border-0 shadow-none" data-open-doc>
    <ArtifactHeader class="h-16 shrink-0 gap-2 bg-transparent py-0 pr-3 pl-3">
      <Button variant="ghost" size="icon-sm" aria-label="Back to the thread" @click="show()"><ArrowLeftIcon /></Button>
      <div class="flex-1"><ArtifactTitle class="truncate font-semibold">{{ docs[doc].title }}</ArtifactTitle><ArtifactDescription class="truncate text-xs">{{ agents[docs[doc].by].name }}, {{ docs[doc].meta }}</ArtifactDescription></div>
      <ArtifactActions>
        <Button v-if="isPage" size="sm" variant="outline" @click="router.push(`/projects/${project}/decide?view=${doc.endsWith('a') ? 'A' : 'B'}`)">Full size</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close" @click="close"><XIcon /></Button>
      </ArtifactActions>
    </ArtifactHeader>
    <ArtifactContent :class="isPage ? 'bg-muted p-4' : 'p-6'">
      <div v-if="isPage" class="overflow-hidden rounded-lg shadow-md ring-1 ring-border" inert><ScaledPage :width="1200"><DocBody :doc="doc" /></ScaledPage></div>
      <DocBody v-else :doc="doc" class="mx-auto max-w-2xl bg-transparent" />
    </ArtifactContent>
  </Artifact>
  <section v-else class="flex h-full flex-col" :aria-label="t.title" data-panel>
    <header class="flex h-16 shrink-0 items-center gap-3 border-b pr-3 pl-4">
      <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" aria-label="Back to the project chat" @click="close"><ArrowLeftIcon /></Button>
      <AgentPortrait :agent="t.agent" class="size-10" />
      <div class="flex-1">
        <h2 ref="heading" tabindex="-1" class="truncate font-semibold text-sm outline-none">{{ t.title }}</h2>
        <p class="mt-0.5 flex items-center gap-3 text-muted-foreground text-xs"><span class="truncate">{{ agents[t.agent].name }}</span><StatusLabel :status="t.status" /></p>
      </div>
      <Button v-if="!back" variant="ghost" size="icon-sm" aria-label="Close thread" @click="close"><XIcon /></Button>
    </header>
    <ThreadTalk :key="thread" :project="project" :thread="t" class="min-h-0 flex-1" @doc="show" @decided="nextTick(() => heading?.focus())" />
  </section>
</template>
