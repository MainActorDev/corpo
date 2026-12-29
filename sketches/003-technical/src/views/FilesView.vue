<script setup lang="ts">
import type { DocId } from '../state'
import type { State } from '../parts/states'
import { ArrowRightIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Head from '../parts/Head.vue'
import Preview from '../parts/Preview.vue'
import RoleMark from '../parts/RoleMark.vue'
import RunId from '../parts/run/RunId.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import { atLeast } from '../size'
import { agents, bytes, directions, docs, fileOf, paths, resultsOf, sizeOf, threads, threadsOf } from '../state'
import FileDetail from './project/FileDetail.vue'
import ProjectBar from './project/ProjectBar.vue'

const props = defineProps<{ project: string }>()
const route = useRoute()
const router = useRouter()
const roomy = atLeast(1200)
const all = resultsOf(props.project)
const open = computed(() => all.value.find(r => r.doc === route.query.doc))
interface Row { doc: DocId, thread: keyof typeof threads, status: State, to: string }
const file = (doc: DocId) => `/projects/${props.project}/files?doc=${doc}`
const rows = (list: typeof all.value): Row[] => list.map(r => ({ doc: r.doc, thread: r.thread.id, status: r.state === 'waiting' ? 'review' : r.state, to: file(r.doc) }))
/** Files that exist already, in threads that are not finished. They open where the work is. */
const making = computed<Row[]>(() => threadsOf(props.project).filter(t => !['done', 'waiting'].includes(t.status)).flatMap(t =>
  t.id === 'design' ? Object.values(directions).map(d => ({ doc: d.doc, thread: t.id, status: t.status, to: `/projects/${props.project}/decide?view=${d.doc.endsWith('a') ? 'A' : 'B'}` })) : t.result ? [{ doc: t.result, thread: t.id, status: t.status, to: `/projects/${props.project}/${t.id}` }] : []))
const groups = computed(() => [
  { name: 'Waits for your answer', list: rows(all.value.filter(r => r.state !== 'approved')) },
  { name: 'In threads that are still open', list: making.value },
  { name: 'Approved', list: rows(all.value.filter(r => r.state === 'approved')) },
].filter(g => g.list.length))
const flat = computed(() => groups.value.flatMap(g => g.list))
/** The file shown beside the list: the one under the pointer or the focus, at first the top one. */
const looking = ref<DocId>()
const shown = computed(() => flat.value.find(r => r.doc === looking.value) ?? flat.value[0]!)
const version = (doc: DocId) => fileOf(doc).versions.at(-1)!
</script>

<template>
  <FileDetail v-if="open" :key="open.doc" :project="project" :doc="open.doc" :thread="open.thread" :state="open.state" />
  <main v-else class="flex flex-col" data-name="Files">
    <ProjectBar :project="project" tab="files" />
    <div v-if="flat.length" class="flex min-h-0 flex-1">
      <div class="flex-1 overflow-y-auto">
        <section v-for="g in groups" :key="g.name" class="border-b" :data-name="g.name">
          <Head :title="g.name" :count="g.list.length" />
          <table class="rows table-fixed">
            <thead><tr><th>File</th><th class="w-34">State</th><th class="w-14 max-sm:hidden">Ver.</th><th class="w-12 max-lg:hidden">By</th><th class="w-34 max-md:hidden">Run</th><th class="num w-16 max-lg:hidden">Lines</th><th class="num w-20 max-lg:hidden">Size</th><th class="num w-26 max-md:hidden">Changed</th></tr></thead>
            <tbody>
              <tr v-for="r in g.list" :key="r.doc" class="cursor-pointer max-md:h-12" :data-result="r.doc" @mouseenter="looking = r.doc" @focusin="looking = r.doc" @click="router.push(r.to)">
                <td><button type="button" :data-to="r.to" :class="['data tap flex w-full items-center text-left outline-none focus-visible:ring-2 focus-visible:ring-ring', shown.doc === r.doc && roomy ? 'text-foreground' : '']" @click.stop="router.push(r.to)"><span class="truncate"><span class="text-muted-foreground">{{ paths[r.doc]!.split('/').slice(0, -1).join('/') }}/</span><span class="open">{{ paths[r.doc]!.split('/').at(-1) }}</span></span></button></td>
                <td><StatusLabel :status="r.status" /></td>
                <td class="data max-sm:hidden">v{{ fileOf(r.doc).versions.length }}</td>
                <td class="max-lg:hidden"><RoleMark :agent="docs[r.doc].by" class="size-4.5" /><span class="sr-only">{{ agents[docs[r.doc].by]!.name }}</span></td>
                <td class="max-md:hidden"><RunId :thread="r.thread" /></td>
                <td class="num data text-muted-foreground max-lg:hidden">{{ sizeOf(r.doc).lines }}</td>
                <td class="num data text-muted-foreground max-lg:hidden">{{ bytes(sizeOf(r.doc).bytes) }}</td>
                <td class="num data text-muted-foreground max-md:hidden">{{ version(r.doc).time }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <aside v-if="roomy" class="flex w-[28rem] shrink-0 flex-col border-l" data-name="Preview">
        <div class="flex min-h-11 items-center gap-3 border-b px-4"><p class="flex-1"><span class="font-medium text-[13px]">{{ docs[shown.doc].title }}</span></p><StatusLabel :status="shown.status" /><Button size="sm" v-to="shown.to">{{ shown.status === 'review' ? 'Review' : 'Open' }}<ArrowRightIcon class="size-3.5" /></Button></div>
        <Preview :key="shown.doc" :doc="shown.doc" :zoom="560" class="aspect-auto min-h-[30rem] flex-1 rounded-none ring-0" @open="router.push(shown.to)" />
        <dl class="data shrink-0 border-t px-4 py-2">
          <div v-for="[k, v] in [['made by', agents[docs[shown.doc].by]!.name], ['version', `v${version(shown.doc).n}, ${version(shown.doc).time}`], ['length', `${sizeOf(shown.doc).lines} lines, ${bytes(sizeOf(shown.doc).bytes)}`], ['change', version(shown.doc).note]]" :key="k" class="flex min-h-6 items-center gap-3"><dt class="w-14 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="truncate">{{ v }}</dd></div>
        </dl>
      </aside>
    </div>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-1 px-6 pb-20 text-center" data-name="No files"><h2 class="font-semibold text-sm">No results yet</h2><p class="text-[13px] text-muted-foreground">Finished work lands here, ready for your answer.</p></div>
  </main>
</template>
