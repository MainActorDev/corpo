<script setup lang="ts">
import type { FilesAnswer, ProjectAnswer } from '../../../server/src/api-types.ts'
import { ArrowRightIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { rowOf, titleOf, type FileRow } from '../state/files'
import { bytes, when } from '../state/format'
import { useAnswer } from '../state/live'
import FilePreview from '../parts/FilePreview.vue'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import RoleMark from '../parts/RoleMark.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import WebMark from '../parts/WebMark.vue'
import { atLeast } from '../size'
import FileDetail from './project/FileDetail.vue'
import ProjectBar from './project/ProjectBar.vue'

const props = defineProps<{ project: string }>()
const route = useRoute()
const router = useRouter()
const roomy = atLeast(1200)
const base = computed(() => `/api/projects/${encodeURIComponent(props.project)}`)
const about = useAnswer<ProjectAnswer>(base)
const answer = useAnswer<FilesAnswer>(() => `${base.value}/files`)
const missing = computed(() => ['not_found', 'bad_input'].includes(answer.problem?.code ?? ''))
const all = computed(() => (answer.data?.files ?? []).map(rowOf))
const wanted = computed(() => typeof route.query.file === 'string' ? route.query.file : undefined)
const open = computed(() => wanted.value ? all.value.find(f => f.versions.some(v => v.versionId === wanted.value)) : undefined)
const groups = computed(() => ([['asks', 'Waits for your answer'], ['open', 'In threads that are still open'], ['done', 'In finished threads']] as const).map(([id, name]) => ({ id, name, list: all.value.filter(f => f.group === id) })).filter(g => g.list.length))
const flat = computed(() => groups.value.flatMap(g => g.list))
/** The file shown beside the list: the one under the pointer or the focus, at first the top one. */
const looking = ref('')
const shown = computed(() => flat.value.find(f => f.path === looking.value) ?? flat.value[0])
const to = (f: FileRow) => ({ path: `/projects/${props.project}/files`, query: { file: f.newest.versionId } })
const folder = (path: string) => path.includes('/') ? `${path.slice(0, path.lastIndexOf('/'))}/` : ''
const facts = computed(() => shown.value ? [['made by', shown.value.newest.agent.name], ['version', `v${shown.value.newest.version}, ${when(shown.value.newest.createdAt)}`], ['length', `${shown.value.newest.lines === null ? '' : `${shown.value.newest.lines} lines, `}${bytes(shown.value.newest.size)}`], ['thread', shown.value.newest.threadTitle]] : [])
useTitle(() => `${open.value ? open.value.path : 'Files'} - Corpo`)
</script>

<template>
  <FileDetail v-if="open" :key="open.path" :project="project" :file="open" :version="wanted!" />
  <main v-else class="flex flex-col" data-name="Files">
    <ProjectBar :project="project" tab="files" :name="missing ? 'Project' : about.data?.project.name ?? ''" />
    <NotFound v-if="missing" what="There is no such project." to="/projects" back="Open the projects" />
    <Loading v-else-if="!answer.data" :problem="answer.problem" @retry="answer.reload" />
    <NotFound v-else-if="wanted" what="This project has no such file." :to="`/projects/${project}/files`" back="Open the files" />
    <div v-else-if="shown" class="flex min-h-0 flex-1">
      <div class="flex-1 overflow-y-auto">
        <section v-for="g in groups" :key="g.id" class="border-b" :data-name="g.name">
          <Head :title="g.name" :count="g.list.length" />
          <table class="rows table-fixed">
            <thead><tr><th>File</th><th class="w-34">State</th><th class="w-14 max-sm:hidden">Ver.</th><th class="w-12 max-lg:hidden">By</th><th class="w-44 max-md:hidden">Thread</th><th class="num w-16 max-2xl:hidden">Lines</th><th class="num w-20 max-2xl:hidden">Size</th><th class="num w-30 max-md:hidden">Changed</th></tr></thead>
            <tbody>
              <tr v-for="f in g.list" :key="f.path" class="cursor-pointer max-md:h-12" :data-result="f.path" @mouseenter="looking = f.path" @focusin="looking = f.path" @click="router.push(to(f))">
                <td><span class="flex items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0 max-sm:py-1"><RouterLink :to="to(f)" :class="['data tap flex max-w-full items-center text-left outline-none focus-visible:ring-2 focus-visible:ring-ring', shown.path === f.path && roomy ? 'text-foreground' : '']" @click.stop><span class="truncate"><span class="text-muted-foreground">{{ folder(f.path) }}</span><span class="open">{{ f.path.split('/').at(-1) }}</span></span></RouterLink><WebMark v-if="f.newest.untrusted" /></span></td>
                <td><StatusLabel :status="f.status" :word="f.word" /></td>
                <td class="data max-sm:hidden">v{{ f.newest.version }}</td>
                <td class="max-lg:hidden"><RoleMark :name="f.newest.agent.name" class="size-4.5" /><span class="sr-only">{{ f.newest.agent.name }}</span></td>
                <td class="max-md:hidden"><RouterLink :to="`/projects/${project}/${f.newest.threadId}`" class="open block truncate" @click.stop>{{ f.newest.threadTitle }}</RouterLink></td>
                <td class="num data text-muted-foreground max-2xl:hidden">{{ f.newest.lines ?? '' }}</td>
                <td class="num data text-muted-foreground max-2xl:hidden">{{ bytes(f.newest.size) }}</td>
                <td class="num data text-muted-foreground max-md:hidden">{{ when(f.newest.createdAt) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <aside v-if="roomy" class="flex w-[28rem] shrink-0 flex-col border-l" data-name="Preview" aria-label="Preview">
        <div class="flex min-h-11 items-center gap-3 border-b px-4"><p class="flex-1 truncate font-medium text-[13px]">{{ titleOf(shown.path, shown.newest) }}</p><StatusLabel :status="shown.status" :word="shown.word" /><Button size="sm" as-child><RouterLink :to="to(shown)" data-open>Open<ArrowRightIcon class="size-3.5" /></RouterLink></Button></div>
        <FilePreview :path="shown.path" :version="shown.newest" class="min-h-0 flex-1" />
        <dl class="data shrink-0 border-t px-4 py-2"><div v-for="[k, v] in facts" :key="k" class="flex min-h-6 items-center gap-3"><dt class="w-14 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="truncate">{{ v }}</dd></div></dl>
      </aside>
    </div>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-1 px-6 pb-20 text-center" data-name="No files"><h2 class="font-semibold text-sm">No files yet</h2><p class="text-[13px] text-muted-foreground">Everything that agents save lands here.</p></div>
  </main>
</template>
