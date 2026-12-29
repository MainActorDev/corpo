<script setup lang="ts">
import type { AgentInfo, FileInfo } from '../../../../server/src/api-types.ts'
import { ArrowLeftIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref, watch } from 'vue'
import { getText, problemOf, type Problem } from '../../state/api'
import { bytes, lines } from '../../state/format'
import { Artifact, ArtifactActions, ArtifactContent, ArtifactDescription, ArtifactHeader, ArtifactTitle } from '../../elements/artifact'
import Loading from '../../parts/Loading.vue'
import { MarkdownText } from '../../parts/markdown'
import Segments from '../../parts/Segments.vue'
import TextFile from '../../parts/TextFile.vue'
import WebMark from '../../parts/WebMark.vue'

/** One saved version of a file. It never changes, so it is asked for once. */
const props = defineProps<{ file: FileInfo, by?: AgentInfo, thread: string, close: string }>()
const text = ref<string | null>(null)
const problem = ref<Problem | null>(null)
const markdown = computed(() => /\.(md|markdown)$/i.test(props.file.path))
const view = ref<'read' | 'raw'>('read')

async function load() {
  const { versionId } = props.file
  text.value = null
  problem.value = null
  try {
    const got = await getText(`/api/files/${encodeURIComponent(versionId)}`)
    if (versionId === props.file.versionId)
      text.value = got
  }
  catch (e) {
    if (versionId === props.file.versionId)
      problem.value = problemOf(e)
  }
}
watch(() => props.file.versionId, load, { immediate: true })
</script>

<template>
  <Artifact class="h-full rounded-none border-0 shadow-none" role="region" :aria-label="file.path" data-open-file>
    <ArtifactHeader class="h-12 shrink-0 gap-2 bg-transparent py-0 pr-3 pl-3">
      <Button variant="ghost" size="icon-sm" as-child><RouterLink :to="thread" aria-label="Back to the thread"><ArrowLeftIcon /></RouterLink></Button>
      <div class="flex-1"><ArtifactTitle class="data truncate font-medium text-foreground">{{ file.path }}</ArtifactTitle><ArtifactDescription class="truncate text-xs"><span v-if="by" class="max-md:hidden">{{ by.name }}, </span><span class="data">version {{ file.version }}<span v-if="text !== null" class="max-md:hidden">, {{ lines(text).length }} lines</span>, {{ bytes(file.size) }}</span></ArtifactDescription></div>
      <ArtifactActions>
        <Segments v-if="markdown" v-model="view" label="Show the file as" :options="[['read', 'Read'], ['raw', 'Raw text']]" />
        <Button variant="ghost" size="icon-sm" class="max-md:hidden" as-child><RouterLink :to="close" aria-label="Close"><XIcon /></RouterLink></Button>
      </ArtifactActions>
    </ArtifactHeader>
    <p v-if="file.untrusted" class="border-b px-4 py-1.5"><WebMark long class="shrink" /></p>
    <Loading v-if="text === null" :problem="problem" @retry="load" />
    <ArtifactContent v-else :class="['outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', markdown && view === 'read' ? 'p-6' : 'p-4 max-md:p-3']" tabindex="0" role="region" aria-label="File text">
      <MarkdownText v-if="markdown && view === 'read'" :text="text" class="mx-auto max-w-2xl" />
      <TextFile v-else :path="file.path" :text="text" data-raw />
    </ArtifactContent>
  </Artifact>
</template>
