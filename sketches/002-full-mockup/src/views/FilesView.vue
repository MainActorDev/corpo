<script setup lang="ts">
import type { DocId } from '../state'
import { MessageSquareIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import Preview from '../parts/Preview.vue'
import { docs, fileOf, resultsOf } from '../state'
import FileDetail from './project/FileDetail.vue'
import ProjectBar from './project/ProjectBar.vue'

const props = defineProps<{ project: string }>()
const route = useRoute()
const router = useRouter()
const all = resultsOf(props.project)
const open = computed(() => all.value.find(r => r.doc === route.query.doc))
const waiting = computed(() => all.value.filter(r => r.state !== 'approved'))
const approved = computed(() => all.value.filter(r => r.state === 'approved'))
const path = (doc: DocId) => `/projects/${props.project}/files?doc=${doc}`
function about(doc: DocId, state: string) {
  const f = fileOf(doc)
  const n = f.comments.length
  return [state === 'changes' ? 'Changes asked' : `Version ${f.versions.length}`, n && `${n} ${n === 1 ? 'comment' : 'comments'}`].filter(Boolean).join(', ')
}
</script>

<template>
  <FileDetail v-if="open" :key="open.doc" :project="project" :doc="open.doc" :thread="open.thread" :state="open.state" />
  <main v-else class="flex flex-col" data-name="Files">
    <ProjectBar :project="project" tab="files" />
    <div v-if="all.length" class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[84rem] px-4 pt-7 pb-16 md:px-8">
        <section v-if="waiting.length" data-name="Waits for your answer">
          <h2 class="text-balance font-semibold text-3xl tracking-tight">{{ waiting.length === 1 ? 'One result waits' : `${waiting.length} results wait` }} for your answer</h2>
          <div class="mt-6 grid gap-x-8 gap-y-8 md:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
            <figure v-for="(r, i) in waiting" :key="r.doc" :class="['flex flex-col', i === 0 && 'md:row-span-2']" :data-result="r.doc">
              <Preview :doc="r.doc" :zoom="i === 0 ? 680 : 560" :class="i === 0 ? 'aspect-[16/10]' : 'aspect-[16/11]'" :data-to="path(r.doc)" @open="router.push(path(r.doc))" />
              <figcaption class="mt-4 flex flex-wrap items-center gap-3"><AgentPortrait :agent="docs[r.doc].by" class="size-10" /><span class="min-w-32 flex-1"><span class="block font-semibold tracking-tight">{{ docs[r.doc].title }}</span><span class="block text-muted-foreground text-sm">{{ about(r.doc, r.state) }}</span></span><Button :variant="i === 0 ? 'default' : 'outline'" v-to="path(r.doc)">Review</Button></figcaption>
            </figure>
          </div>
        </section>
        <section v-if="approved.length" :class="waiting.length && 'mt-14'" data-name="Approved">
          <h2 :class="['font-semibold tracking-tight', waiting.length ? 'text-xl' : 'text-3xl']">Approved</h2>
          <div class="mt-5 grid grid-cols-6 gap-x-6 gap-y-8 max-md:grid-cols-2 max-md:gap-x-4">
            <figure v-for="(r, i) in approved" :key="r.doc" :class="i % 5 < 2 ? 'col-span-3 max-md:col-span-2' : 'col-span-2 max-md:col-span-1'" :data-result="r.doc">
              <Preview :doc="r.doc" :class="i % 5 < 2 ? 'aspect-[16/9]' : 'aspect-[4/3]'" :data-to="path(r.doc)" @open="router.push(path(r.doc))" />
              <figcaption class="mt-3 flex items-center gap-2.5 text-sm"><AgentPortrait :agent="docs[r.doc].by" class="size-7" /><span class="flex-1 truncate font-medium">{{ docs[r.doc].title }}</span><span v-if="fileOf(r.doc).comments.length" class="flex items-center gap-1 text-muted-foreground text-xs tabular-nums"><MessageSquareIcon class="size-3.5" />{{ fileOf(r.doc).comments.length }}</span></figcaption>
            </figure>
          </div>
        </section>
      </div>
    </div>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-20 text-center" data-name="No files"><h2 class="font-semibold text-xl tracking-tight">No results yet</h2><p class="text-muted-foreground">Finished work lands here, ready for your answer.</p></div>
  </main>
</template>
