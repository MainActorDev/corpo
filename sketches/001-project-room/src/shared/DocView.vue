<script setup lang="ts">
import type { DocId } from './story'
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import {
  Artifact,
  ArtifactActions,
  ArtifactClose,
  ArtifactContent,
  ArtifactDescription,
  ArtifactHeader,
  ArtifactTitle,
} from '../elements/artifact'
import DirectionArt from './DirectionArt.vue'
import { agents, docs, threads, ui } from './story'

const props = defineProps<{ doc: DocId, back?: boolean, closable?: boolean }>()
const emit = defineEmits<{ close: [], back: [], show: [doc: DocId] }>()

const isDirection = computed(() => props.doc.startsWith('direction'))
const sub = computed(() => {
  if (props.doc === 'examples')
    return '3 of 5 found'
  if (isDirection.value && ui.picked === (props.doc === 'direction-a' ? 'A' : 'B'))
    return 'Your pick'
  return agents[docs[props.doc].by].name
})
const tools = [
  ['Mastra', 'TypeScript agent framework', 'Workflows'],
  ['LangGraph', 'Agent graphs in Python and JavaScript', 'Long runs with state'],
  ['Langfuse', 'Open source tracing', 'Traces and evals'],
  ['Steward', 'TypeScript runtime with a console', 'Limits and approvals'],
]
const examples = [
  ['Opens with a short demo', 'The product runs before a word of pitch.'],
  ['Leads with one number', 'A single result carries the headline.'],
  ['Names the problem first', 'The reader nods, then meets the tool.'],
]
</script>

<template>
  <Artifact class="h-full rounded-none border-0 shadow-none" data-doc>
    <ArtifactHeader class="h-14 shrink-0 gap-2 bg-transparent py-0">
      <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" aria-label="Back to thread" @click="emit('back')">
        <ArrowLeftIcon />
      </Button>
      <div class="flex-1">
        <ArtifactTitle class="truncate">{{ docs[doc].title }}</ArtifactTitle>
        <ArtifactDescription class="truncate text-xs">{{ sub }}</ArtifactDescription>
      </div>
      <ArtifactActions>
        <template v-if="isDirection">
          <Button
            v-for="d in (['a', 'b'] as const)" :key="d" size="icon-sm"
            :variant="doc === `direction-${d}` ? 'secondary' : 'ghost'"
            :aria-pressed="doc === `direction-${d}`" :aria-label="`Show direction ${d.toUpperCase()}`"
            @click="emit('show', `direction-${d}`)"
          >
            {{ d.toUpperCase() }}
          </Button>
        </template>
        <ArtifactClose v-if="closable" @click="emit('close')" />
      </ArtifactActions>
    </ArtifactHeader>

    <ArtifactContent v-if="doc === 'comparison'" class="p-6">
      <h3 class="text-balance font-semibold text-xl leading-snug tracking-tight">
        Steward pairs a runtime with a console
      </h3>
      <table class="mt-6 w-full text-left text-sm">
        <thead class="text-muted-foreground text-xs">
          <tr class="border-b">
            <th class="py-2 pr-3 font-medium">Tool</th><th class="py-2 pr-3 font-medium">What it is</th><th class="py-2 font-medium">Built for</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="[name, what, best] in tools" :key="name" :class="['border-b align-top last:border-0', name === 'Steward' && 'text-primary']">
            <th class="py-3 pr-3 font-medium">{{ name }}</th><td class="py-3 pr-3">{{ what }}</td><td class="py-3">{{ best }}</td>
          </tr>
        </tbody>
      </table>
      <h4 class="mt-6 font-medium text-sm">For the page</h4>
      <ul class="mt-2 list-disc space-y-1 pl-4 text-muted-foreground text-sm">
        <li>Lead with control over what agents do.</li>
        <li>Show the console near the top.</li>
      </ul>
    </ArtifactContent>

    <ArtifactContent v-else-if="isDirection" class="bg-muted/50 p-6">
      <div class="mx-auto max-w-md overflow-hidden rounded-md shadow-md ring-1 ring-border">
        <DirectionArt :dir="doc === 'direction-a' ? 'a' : 'b'" full />
      </div>
    </ArtifactContent>

    <ArtifactContent v-else class="p-6">
      <ol class="space-y-6">
        <li v-for="([title, why], i) in examples" :key="title" class="flex gap-4">
          <span class="w-5 shrink-0 font-semibold text-2xl text-muted-foreground tabular-nums leading-none">{{ i + 1 }}</span>
          <div>
            <p class="font-medium text-sm">{{ title }}</p>
            <p class="mt-1 text-muted-foreground text-sm">{{ why }}</p>
          </div>
        </li>
      </ol>
      <p v-if="threads.examples.status !== 'done'" class="mt-6 border-t pt-4 text-muted-foreground text-sm">
        2 still missing
      </p>
    </ArtifactContent>
  </Artifact>
</template>
