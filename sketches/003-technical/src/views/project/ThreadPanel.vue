<script setup lang="ts">
import type { DocId, ThreadId } from '../../state'
import { ArrowLeftIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Artifact, ArtifactActions, ArtifactContent, ArtifactDescription, ArtifactHeader, ArtifactTitle } from '../../elements/artifact'
import DocBody from '../../docs/DocBody.vue'
import RoleMark from '../../parts/RoleMark.vue'
import ScaledPage from '../../parts/ScaledPage.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { agents, bytes, docs, paths, sizeOf, threads } from '../../state'
import RunIds from '../../parts/run/RunIds.vue'
import NotStarted from './NotStarted.vue'
import RunView from './RunView.vue'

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
    <ArtifactHeader class="h-12 shrink-0 gap-2 bg-transparent py-0 pr-3 pl-3">
      <Button variant="ghost" size="icon-sm" aria-label="Back to the thread" @click="show()"><ArrowLeftIcon /></Button>
      <div class="flex-1"><ArtifactTitle class="data truncate font-medium text-foreground">{{ paths[doc] }}</ArtifactTitle><ArtifactDescription class="truncate text-xs">{{ agents[docs[doc].by].name }}, <span class="data">{{ sizeOf(doc).lines }} lines, {{ bytes(sizeOf(doc).bytes) }}</span></ArtifactDescription></div>
      <ArtifactActions>
        <Button v-if="isPage" size="sm" variant="outline" @click="router.push(`/projects/${project}/decide?view=${doc.endsWith('a') ? 'A' : 'B'}`)">Full size</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close" @click="close"><XIcon /></Button>
      </ArtifactActions>
    </ArtifactHeader>
    <ArtifactContent :class="isPage ? 'bg-inset p-4' : 'p-6'">
      <div v-if="isPage" class="overflow-hidden rounded-md border" inert><ScaledPage :width="1200"><DocBody :doc="doc" /></ScaledPage></div>
      <DocBody v-else :doc="doc" class="mx-auto max-w-2xl bg-transparent" />
    </ArtifactContent>
  </Artifact>
  <section v-else class="flex h-full flex-col" :aria-label="t.title" data-panel>
    <header class="flex min-h-12 shrink-0 items-center gap-2.5 border-b py-1.5 pr-2 pl-4 max-md:pl-3">
      <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" aria-label="Back to the project chat" @click="close"><ArrowLeftIcon /></Button>
      <RoleMark :agent="t.agent" class="size-7" />
      <div class="flex-1">
        <h2 ref="heading" tabindex="-1" class="font-semibold text-sm leading-5 outline-none">{{ t.title }}</h2>
        <p class="flex items-center gap-4 text-xs max-md:hidden"><RouterLink :to="`/company/${t.agent}`" class="shrink-0 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{{ agents[t.agent].name }}</RouterLink><RunIds v-if="t.status !== 'waiting'" :thread="t" /></p>
      </div>
      <StatusLabel :status="t.status" class="pr-1" />
      <Button v-if="!back" variant="ghost" size="icon-sm" aria-label="Close thread" @click="close"><XIcon /></Button>
    </header>
    <NotStarted v-if="t.status === 'waiting'" :key="`${thread}-waits`" :project="project" :thread="t" class="min-h-0 flex-1" @doc="show" />
    <RunView v-else :key="thread" :project="project" :thread="t" class="min-h-0 flex-1" @doc="show" @decided="nextTick(() => heading?.focus())" />
  </section>
</template>
