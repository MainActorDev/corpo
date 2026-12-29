<script setup lang="ts">
import type { Step, Thread } from '../../state'
import { CheckIcon } from '@lucide/vue'
import { FileTree, FileTreeFile, FileTreeFolder } from '../../elements/file-tree'
import { computed, ref } from 'vue'
import { CodeBlock, CodeBlockFilename, CodeBlockHeader } from '../../elements/code-block'
import { languageOf } from '../../elements/code-block/utils'
import { Commit, CommitContent, CommitFile, CommitFileAdditions, CommitFileChanges, CommitFileInfo, CommitFilePath, CommitFiles, CommitFileStatus, CommitHash, CommitHeader, CommitMessage } from '../../elements/commit'
import { StackTrace, StackTraceContent, StackTraceCopyButton, StackTraceError, StackTraceErrorMessage, StackTraceErrorType, StackTraceFrames, StackTraceHeader } from '../../elements/stack-trace'
import { Terminal, TerminalActions, TerminalContent, TerminalCopyButton, TerminalHeader, TerminalTitle } from '../../elements/terminal'
import { Test, TestResults, TestResultsDuration, TestResultsHeader, TestResultsSummary, TestSuite, TestSuiteContent, TestSuiteName, TestSuiteStats } from '../../elements/test-results'
import { e2eTotal, lines, liveOutput, run } from '../../state'
import { frozen } from '../../size'
import LiveWork from '../LiveWork.vue'
import Preview from '../Preview.vue'
import CopyText from './CopyText.vue'
import DiffBlock from './DiffBlock.vue'

/** What one step did, in full. */
const props = defineProps<{ step: Step, thread: Thread, short?: boolean }>()
const b = computed(() => props.step.body)
const raw = ref(false)
const live = computed(() => props.step.state === 'running')
/** The design file gets a short, still tail. */
const text = computed(() => frozen.on ? liveOutput(shown.value).split('\n').slice(-7).join('\n') : liveOutput(shown.value))
const shown = computed(() => run.held ?? run.tested)
const tests = computed(() => b.value?.type === 'tests' ? b.value.suites.flatMap(s => s.tests) : [])
const failed = computed(() => tests.value.filter(t => t.state === 'failed').length)
const hold = () => run.held = run.held === null ? run.tested : null
const tab = 'data tap rounded-sm px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <LiveWork v-if="live && step.tool === 'write' && thread.id === 'brief'" :thread="thread" :class="['rounded-md border bg-card', short ? 'h-[182px]' : 'h-[262px]']" />
  <p v-else-if="live && b?.type !== 'terminal'" class="data rounded-md border bg-inset px-3 py-2 text-muted-foreground">Waiting for the answer</p>

  <CodeBlock v-else-if="b?.type === 'code'" :code="b.code" :language="languageOf(b.path)" content-class="max-h-80">
    <CodeBlockHeader class="min-h-8 border-b bg-transparent py-0 pr-1"><CodeBlockFilename class="data truncate text-foreground">{{ b.path }}</CodeBlockFilename><span class="data flex shrink-0 items-center gap-2"><span v-if="b.fresh">new file, <span class="text-ok">+{{ lines(b.code).length }}</span></span><CopyText icon :text="b.code" what="the file" /></span></CodeBlockHeader>
  </CodeBlock>

  <DiffBlock v-else-if="b?.type === 'diff'" :path="b.path" :before="b.before" :after="b.after" />

  <Terminal v-else-if="b?.type === 'terminal'" :output="live && thread.id === 'form' ? text : live ? '' : b.output" :is-streaming="live && run.held === null" :auto-scroll="!live || run.held === null">
    <TerminalHeader>
      <TerminalTitle>{{ live && thread.id === 'form' ? `${shown} of ${e2eTotal} tests` : live ? 'running' : step.state === 'stopped' ? 'Stopped' : step.exit === undefined ? step.tool : `exit ${step.exit}` }}</TerminalTitle>
      <TerminalActions>
        <button v-if="live && thread.id === 'form'" type="button" :class="[tab, 'h-6 text-foreground hover:bg-accent']" data-follow :aria-pressed="run.held === null" @click="hold">{{ run.held === null ? 'Pause output' : `Follow, ${run.tested - run.held} new lines` }}</button>
        <CopyText icon :text="step.arg" what="the command" />
        <TerminalCopyButton v-if="!live && b.output" />
      </TerminalActions>
    </TerminalHeader>
    <TerminalContent :command="step.arg" :class="live ? short ? 'h-32' : 'h-36 px-2' : ''" />
  </Terminal>

  <div v-else-if="b?.type === 'tests'" class="space-y-2">
    <StackTrace v-if="b.trace" :trace="b.trace" default-open>
      <StackTraceHeader><StackTraceError><StackTraceErrorType /><StackTraceErrorMessage /></StackTraceError><StackTraceCopyButton /></StackTraceHeader>
      <StackTraceContent><StackTraceFrames /></StackTraceContent>
    </StackTrace>
    <TestResults :summary="{ passed: tests.length - failed, failed, skipped: 0, total: tests.length, duration: b.ms }">
      <TestResultsHeader class="border-b"><TestResultsSummary /><span class="flex items-center gap-1 text-muted-foreground"><TestResultsDuration class="mr-2" /><button v-for="v in [false, true]" :key="String(v)" type="button" :aria-pressed="raw === v" :class="[tab, 'h-6', raw === v ? 'bg-accent text-foreground' : 'hover:text-foreground']" @click="raw = v">{{ v ? 'Output' : 'Tests' }}</button><CopyText icon :text="step.arg" what="the command" /></span></TestResultsHeader>
      <Terminal v-if="raw" :output="b.output" :auto-scroll="false" class="rounded-t-none border-0"><TerminalContent :command="step.arg" class="max-h-96" /></Terminal>
      <template v-else><TestSuite v-for="s in b.suites" :key="s.file" :name="s.file" :status="s.tests.some(t => t.state === 'failed') ? 'failed' : 'passed'" default-open>
        <TestSuiteName>{{ s.file }}<TestSuiteStats class="sr-only" :passed="s.tests.length" /></TestSuiteName>
        <TestSuiteContent><Test v-for="t in s.tests" :key="t.name" :name="t.name" :status="t.state" :duration="t.ms" /></TestSuiteContent>
      </TestSuite></template>
    </TestResults>
  </div>

  <Commit v-else-if="b?.type === 'commit'" default-open>
    <CommitHeader as="button"><span class="flex flex-1 items-center gap-3 text-left"><CommitHash class="shrink-0">{{ b.hash }}</CommitHash><CommitMessage class="flex-1 truncate">{{ b.message }}</CommitMessage></span><span class="data shrink-0 text-muted-foreground">{{ b.files.length }} {{ b.files.length === 1 ? 'file' : 'files' }} <span class="text-ok">+{{ b.files.reduce((n, f) => n + f.add, 0) }}</span></span><CopyText icon :text="b.hash" what="the commit" /></CommitHeader>
    <CommitContent><CommitFiles><CommitFile v-for="f in b.files" :key="f.path"><CommitFileInfo><CommitFileStatus status="added" /><CommitFilePath>{{ f.path }}</CommitFilePath></CommitFileInfo><CommitFileChanges><CommitFileAdditions :count="f.add" /></CommitFileChanges></CommitFile></CommitFiles></CommitContent>
  </Commit>

  <FileTree v-else-if="b?.type === 'tree'" :default-expanded="new Set(['docs', 'src'])" class="rounded-md border bg-card p-1">
    <FileTreeFolder path="docs" name="docs"><FileTreeFile v-for="n in ['audience.md', 'comparison.md', 'faq.md', 'sections.md']" :key="n" :path="`docs/${n}`" :name="n" /></FileTreeFolder>
    <FileTreeFolder path="src" name="src"><FileTreeFile path="src/main.ts" name="main.ts" /></FileTreeFolder>
    <FileTreeFile v-for="n in ['index.html', 'package.json', 'playwright.config.ts', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts']" :key="n" :path="n" :name="n" />
  </FileTree>

  <ul v-else-if="b?.type === 'results'" class="divide-y rounded-md border bg-card">
    <li v-for="r in b.items" :key="r.url" class="flex min-h-9 flex-wrap items-center gap-x-3 px-3 py-1"><span class="text-[13px]">{{ r.title }}</span><span class="data flex-1 truncate text-muted-foreground">{{ r.url }}</span><span :class="['text-xs', r.used ? 'text-foreground' : 'text-muted-foreground']">{{ r.used ? 'Read' : 'Skipped' }}</span></li>
  </ul>

  <div v-else-if="b?.type === 'page'" class="rounded-md border bg-card">
    <p class="data flex min-h-8 items-center border-b pl-3"><span class="flex-1 truncate">{{ b.url }}</span><CopyText icon :text="`https://${b.url}`" what="the address" /></p>
    <div class="space-y-1 px-3 py-2 text-[13px] leading-5"><p class="text-muted-foreground text-xs">Kept from this page</p><p v-for="l in b.text" :key="l">{{ l }}</p></div>
  </div>

  <Preview v-else-if="b?.type === 'picture'" :doc="b.doc" flat :class="b.doc === 'logo' ? 'aspect-[5/2]' : 'aspect-[16/10]'" />

  <figure v-else-if="b?.type === 'shots'" class="overflow-hidden rounded-md border bg-card"><Preview :doc="b.doc" flat :class="['rounded-none ring-0', b.doc === 'logo' ? 'aspect-[5/2]' : 'aspect-[16/9]']" /><figcaption class="data flex min-h-8 items-center gap-3 border-t px-3 text-muted-foreground"><span class="truncate">{{ step.arg }}</span><span class="ml-auto shrink-0">{{ b.sizes.join(', ') }} px</span></figcaption></figure>

  <ul v-else-if="b?.type === 'tasks'" class="divide-y rounded-md border bg-card">
    <li v-for="[name, state] in b.items" :key="name" class="flex min-h-8 items-center gap-2 px-3 text-[13px]"><CheckIcon v-if="state === 'done'" class="size-3 text-ok" /><span class="flex-1">{{ name }}</span><span class="text-muted-foreground text-xs">{{ state }}</span></li>
  </ul>

  <p v-else class="data rounded-md border bg-inset px-3 py-2 text-muted-foreground">Written to the branch. Open the file in the working folder.</p>
</template>
