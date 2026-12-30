<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, onMounted, ref } from 'vue'
import { isMarkdown, useFileText } from '../../state/file-text'
import { markOf, titleOf, type FileRow } from '../../state/files'
import { bytes, when } from '../../state/format'
import { useAnswer } from '../../state/live'
import type { QuestionsAnswer } from '../../../../server/src/api-types.ts'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import { MarkdownText } from '../../parts/markdown'
import PageFrame from '../../parts/PageFrame.vue'
import RoleMark from '../../parts/RoleMark.vue'
import CopyText from '../../parts/run/CopyText.vue'
import Segments from '../../parts/Segments.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import TextFile from '../../parts/TextFile.vue'
import WebMark from '../../parts/WebMark.vue'

/** One file, large, with all its versions. The address names the version. */
const props = defineProps<{ project: string, file: FileRow, version: string }>()
const at = computed(() => props.file.versions.find(v => v.versionId === props.version)!)
const newest = computed(() => props.file.newest)
const isPage = computed(() => at.value.direction !== null)
const drawn = computed(() => isPage.value || isMarkdown(props.file.path))
const view = ref<'read' | 'raw'>('read')
const screen = ref<'laptop' | 'phone'>('laptop')
const asPage = computed(() => isPage.value && view.value === 'read')
const { text, problem, load } = useFileText(() => asPage.value ? undefined : at.value.versionId)
const mark = computed(() => markOf(at.value))
const questions = useAnswer<QuestionsAnswer>(() => mark.value.word === 'Waits for you' ? '/api/questions' : null)
/** The open question in which this very version stands. */
const asks = computed(() => questions.data?.questions.find(q => q.decision?.directions.some(d => d.versionId === at.value.versionId)))
const facts = computed(() => [['path', props.file.path], ['made by', at.value.agent.name], ['version', `v${at.value.version} of ${newest.value.version}`], ...at.value.lines === null ? [] : [['length', `${at.value.lines} lines`]], ['size', bytes(at.value.size)]] as [string, string][])
const to = (versionId: string) => ({ path: `/projects/${props.project}/files`, query: { file: versionId } })
const title = ref<HTMLElement | null>(null)
onMounted(() => title.value?.focus({ preventScroll: true }))
</script>

<template>
  <main class="flex flex-col" data-name="File">
    <header class="flex min-h-12 shrink-0 items-center gap-2.5 border-b px-3" data-name="File bar">
      <Button variant="ghost" size="icon-sm" as-child><RouterLink :to="`/projects/${project}/files`" aria-label="Back to files"><ArrowLeftIcon /></RouterLink></Button>
      <RoleMark :name="at.agent.name" class="size-7 max-md:hidden" />
      <div class="flex-1"><h1 ref="title" tabindex="-1" class="truncate font-semibold text-sm leading-5 outline-none">{{ titleOf(file.path, at) }}</h1><p class="data truncate text-muted-foreground">{{ file.path }}</p></div>
      <StatusLabel role="status" :status="mark.status" :word="mark.word" data-file-state />
    </header>
    <div class="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
      <div :class="['flex flex-1 flex-col bg-inset p-6 max-lg:flex-none max-md:p-3', !asPage && 'overflow-y-auto max-lg:overflow-visible']" data-name="Paper">
        <div v-if="drawn || at !== newest" class="mb-3 flex w-full flex-wrap items-center gap-3 text-[13px]">
          <Segments v-if="drawn" v-model="view" label="Show the file as" :options="[['read', isPage ? 'Page' : 'Read'], ['raw', 'Raw text']]" />
          <Segments v-if="asPage" v-model="screen" label="Screen" :options="[['laptop', 'Laptop'], ['phone', 'Phone']]" />
          <template v-if="at !== newest"><span class="min-w-40 flex-1 md:text-right" data-old>Version {{ at.version }}, replaced by version {{ newest.version }}</span><Button size="sm" variant="outline" as-child><RouterLink :to="to(newest.versionId)" replace>Show the newest</RouterLink></Button></template>
        </div>
        <div v-if="asPage" class="min-h-0 w-full flex-1 overflow-hidden rounded-md border max-lg:h-[60vh] max-lg:flex-none"><PageFrame :key="at.versionId" :version-id="at.versionId" :view="screen" :title="`Page ${titleOf(file.path, at)}`" /></div>
        <Loading v-else-if="text === null" :problem="problem" @retry="load" />
        <TextFile v-else-if="view === 'raw' || !drawn" class="mx-auto w-full max-w-4xl" :path="file.path" :text="text" data-raw />
        <div v-else class="mx-auto w-full max-w-3xl rounded-md border bg-card p-11 max-md:p-5"><MarkdownText :text="text" /></div>
      </div>
      <aside class="w-96 shrink-0 overflow-y-auto border-l max-lg:w-full max-lg:overflow-visible max-lg:border-t max-lg:border-l-0" data-name="Review">
        <section class="pb-2" data-name="About"><Head title="File"><Button v-if="asks" size="sm" as-child><RouterLink :to="{ path: `/projects/${project}/decide/${asks.id}`, query: { view: at.direction?.letter } }" data-compare>Compare and pick</RouterLink></Button><Button size="sm" variant="ghost" class="-mr-2" as-child><RouterLink :to="`/projects/${project}/${at.threadId}`">Thread</RouterLink></Button></Head>
          <p v-if="at.direction" class="px-4 pb-2 text-[13px] leading-5 [overflow-wrap:anywhere]" data-line>{{ at.direction.line }}</p>
          <dl class="data"><div v-for="[k, v] in facts" :key="k" class="flex min-h-7 items-center px-4"><dt class="w-20 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="truncate"><CopyText v-if="k === 'path'" :text="v" what="the path" /><template v-else>{{ v }}</template></dd></div><div class="flex min-h-7 items-center px-4"><dt class="w-20 shrink-0 text-muted-foreground">thread</dt><dd class="truncate font-sans text-[13px]">{{ at.threadTitle }}</dd></div></dl>
          <p v-if="at.untrusted" class="px-4 pt-2"><WebMark long class="shrink whitespace-normal" /></p>
        </section>
        <section class="border-t" data-name="Versions">
          <Head title="Versions" :count="file.versions.length" />
          <ul class="divide-y divide-border/60 border-t">
            <li v-for="v in [...file.versions].reverse()" :key="v.versionId"><RouterLink :to="to(v.versionId)" replace :aria-current="at === v || undefined" :data-version="v.version" :class="['tap flex min-h-9 w-full items-center gap-3 px-4 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', at === v ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']"><span class="data w-6 shrink-0">v{{ v.version }}</span><span class="flex-1 truncate">{{ v.direction?.name ?? v.threadTitle }}</span><StatusLabel v-if="v.direction" :status="markOf(v).status" :word="markOf(v).word" /><WebMark v-else-if="v.untrusted" /><span class="data shrink-0 text-muted-foreground">{{ when(v.createdAt) }}</span></RouterLink></li>
          </ul>
        </section>
      </aside>
    </div>
  </main>
</template>
