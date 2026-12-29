<script setup lang="ts">
import type { DocId, ThreadId } from '../../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Conversation, ConversationContent, ConversationScrollButton } from '../../elements/conversation'
import { Suggestion } from '../../elements/suggestion'
import { Terminal, TerminalContent } from '../../elements/terminal'
import { TestResults, TestResultsHeader, TestResultsSummary } from '../../elements/test-results'
import AgentMessage from '../../parts/AgentMessage.vue'
import RoleMark from '../../parts/RoleMark.vue'
import Composer from '../../parts/Composer.vue'
import ExamplesFound from '../../parts/ExamplesFound.vue'
import LiveWork from '../../parts/LiveWork.vue'
import Preview from '../../parts/Preview.vue'
import CopyText from '../../parts/run/CopyText.vue'
import DiffBlock from '../../parts/run/DiffBlock.vue'
import FileRow from '../../parts/run/FileRow.vue'
import RunLine from '../../parts/run/RunLine.vue'
import Rule from '../../parts/Rule.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import ThreadLink from '../../parts/ThreadLink.vue'
import YouMessage from '../../parts/YouMessage.vue'
import { frozen } from '../../size'
import { agentNow, agents, asksYou, directions, feeds, firstCommit, fix, projectName, projects, question, send, speedReport, team, threads } from '../../state'

const props = defineProps<{ project: string, thread?: ThreadId }>()
const router = useRouter()
/** DESIGN draws today only, and the last posts beside an open thread. The full history would make a very tall screen. */
const feed = computed(() => {
  const all = feeds[props.project] ?? []
  if (!frozen.on)
    return all
  return props.thread ? all.slice(-2) : all.slice(Math.max(0, all.findLastIndex(p => p.kind === 'day')))
})
const about = computed(() => projects.find(p => p.id === props.project))
const members = computed(() => about.value?.agents ?? team.slice(0, 5))
const first = computed(() => members.value.includes('pm') ? 'pm' : members.value[0] ?? 'pm')
const box = ref<InstanceType<typeof Conversation> | null>(null)
const gap = ref(20)
const column = computed(() => ['mx-auto w-full px-4', props.thread ? 'max-w-[46rem]' : 'max-w-[52rem]'])
const unit = 'mt-1 shrink-0 divide-y overflow-hidden rounded-md border bg-card'

const open = (id: ThreadId, doc?: DocId) => router.push({ path: `/projects/${props.project}/${id}`, query: doc ? { doc } : {} })
watch(() => feed.value.length, () => nextTick(() => box.value?.scrollToBottom()))
// A thin rest of a message under the header looks broken, so push it out of view.
async function tidy() {
  await nextTick()
  const el = box.value?.box
  if (!el || el.scrollHeight <= el.clientHeight || el.scrollHeight - el.scrollTop - el.clientHeight > 24)
    return
  const top = el.getBoundingClientRect().top
  const posts = [...el.querySelectorAll('[data-post]')].map(p => p.getBoundingClientRect())
  const cut = posts.findIndex(r => r.top < top && r.bottom > top)
  const rest = cut < 0 ? 0 : posts[cut]!.bottom - top + 4
  if (rest && rest < 170)
    gap.value += rest / Math.max(1, posts.length - 1 - cut)
  await nextTick()
  box.value?.scrollToBottom()
}
onMounted(() => {
  tidy()
  // Once more when the pictures have their size.
  setTimeout(tidy, 250)
})
</script>

<template>
  <section class="flex flex-col" aria-label="Project chat">
    <Conversation ref="box" aria-label="Messages" :initial="feed.length ? 'bottom' : 'top'">
      <div v-if="!feed.length" class="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col justify-center px-4 py-10" data-name="Empty project">
        <h2 class="text-balance font-semibold text-lg leading-6 tracking-tight">{{ about?.goal ?? `${projectName(project)} is empty` }}</h2>
        <p class="mt-1 text-[13px] text-muted-foreground"><template v-if="about?.goal">{{ members.length }} {{ members.length === 1 ? 'agent is' : 'agents are' }} ready. Each task stops after {{ about.limit }} min.</template><template v-else>Say what you need. The Coordinator opens the threads.</template></p>
        <ul class="mt-4 divide-y divide-border/60 rounded-md border bg-card" aria-label="Agents in this project"><li v-for="a in members" :key="a" class="flex min-h-9 items-center gap-2.5 px-3 text-[13px]"><RoleMark :agent="a" /><span class="w-36 shrink-0">{{ agents[a]!.name }}</span><span class="flex-1 truncate text-muted-foreground max-sm:hidden">{{ agents[a]!.line }}</span><StatusLabel :status="agentNow(a).status" class="max-sm:ml-auto" /></li></ul>
        <div v-if="about?.goal" class="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-primary/50 bg-card p-3" data-first-step>
          <RoleMark :agent="first" class="size-7" /><p class="min-w-40 flex-1 text-[13px]"><span class="block font-medium">First, get a plan</span><span class="block text-muted-foreground">The {{ agents[first].name }} splits the goal into tasks and asks you before work starts.</span></p>
          <Button @click="send(`@${agents[first].name} make a plan for this goal: ${about!.goal}`, [], project)">Ask for a plan</Button>
        </div>
        <div v-else class="mt-3 flex flex-wrap gap-1.5"><Suggestion v-for="s in ['Find what is out of date', 'Write a plan first']" :key="s" :suggestion="s" @click="send(s, [], project)" /></div>
      </div>
      <ConversationContent v-else :class="[column, 'py-4']" :style="{ gap: `${gap}px` }">
        <template v-for="(p, i) in feed" :key="i">
          <Rule v-if="p.kind === 'day'" data-post class="py-1 font-medium">{{ p.text }}</Rule>
          <YouMessage v-else-if="p.kind === 'you'" data-post :text="p.text" :files="p.files" :pending="p.pending" />
          <AgentMessage v-else-if="p.kind === 'say'" data-post :by="p.by" :time="p.time" :text="p.text" :stream="p.stream" />
          <AgentMessage v-else-if="p.kind === 'queue'" data-post :by="p.by" :time="p.time" :text="p.text">
            <div :class="unit"><ThreadLink v-for="id in p.threads" :key="id" :id="id" :active="thread === id" :note="threads[id].status === 'waiting' ? threads[id].waitsFor : undefined" @open="open(id)" /></div>
          </AgentMessage>
          <AgentMessage v-else-if="p.kind === 'update'" data-post :by="p.by" :time="p.time" :text="p.text">
            <div :class="unit" data-update>
              <DiffBlock v-bind="fix" class="rounded-none border-0" />
              <TestResults :summary="{ passed: 8, failed: 0, skipped: 0, total: 8, duration: 220 }" class="rounded-none border-0"><TestResultsHeader class="border-0"><TestResultsSummary /><span class="data text-muted-foreground">pnpm vitest run</span></TestResultsHeader></TestResults>
              <p class="data flex min-h-8 items-center gap-3 px-3"><CopyText :text="firstCommit.hash" what="the commit" /><span class="flex-1 truncate">{{ firstCommit.message }}</span><span class="text-muted-foreground">{{ firstCommit.files.length }} files <span class="text-ok">+{{ firstCommit.files.reduce((n, f) => n + f.add, 0) }}</span></span></p>
            </div>
          </AgentMessage>
          <AgentMessage v-else data-post :by="p.by" :time="threads[p.thread].status === 'done' ? threads[p.thread].time.includes(':') ? threads[p.thread].time : p.time : p.time" :text="threads[p.thread].status === 'needs' || threads[p.thread].status === 'done' ? (threads[p.thread].closing ?? p.text) : threads[p.thread].status === 'stopped' ? 'I ran out of time.' : undefined">
            <!-- One unit for each thread: the run in one line, what it made, and the way in. -->
            <div :class="unit" :data-ask="asksYou(threads[p.thread]) || undefined">
              <RunLine :thread="p.thread" class="min-h-8 px-3 max-md:py-1.5" />
              <template v-if="thread !== p.thread">
                <template v-if="threads[p.thread].status === 'done' && threads[p.thread].result">
                  <Terminal v-if="p.thread === 'speed'" :output="speedReport.output" :auto-scroll="false" class="rounded-none border-0"><TerminalContent :command="speedReport.command" /></Terminal>
                  <Preview v-else-if="p.thread === 'logo' || p.thread === 'design'" :doc="threads[p.thread].result!" class="aspect-[5/2] rounded-none ring-0" @open="open(p.thread, threads[p.thread].result)" />
                  <FileRow :doc="threads[p.thread].result!" :by="p.by" @open="open(p.thread, threads[p.thread].result)" />
                </template>
                <LiveWork v-else-if="threads[p.thread].status === 'working'" :thread="threads[p.thread]" class="h-45" />
                <template v-else-if="asksYou(threads[p.thread])">
                  <div v-if="threads[p.thread].status === 'needs'" class="grid grid-cols-2 divide-x"><figure v-for="(d, k) in directions" :key="d.doc"><Preview :doc="d.doc" class="aspect-[16/10] rounded-none ring-0" :data-to="`/projects/${project}/decide`" @open="router.push(`/projects/${project}/decide?view=${k}`)" /><figcaption class="flex h-8 items-center gap-2 border-t px-3 text-[13px]"><span class="font-semibold">{{ k }}</span><span class="truncate text-muted-foreground">{{ d.name }}</span></figcaption></figure></div>
                  <div v-else-if="p.thread === 'examples'" class="p-3"><ExamplesFound /></div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                    <span class="min-w-40 flex-1 text-balance font-semibold text-sm leading-snug">{{ question(threads[p.thread]) }}</span>
                    <Button v-if="threads[p.thread].status === 'needs'" size="sm" class="h-7" :variant="thread ? 'outline' : 'default'" :data-to="`/projects/${project}/decide`" @click="router.push(`/projects/${project}/decide`)">Compare and pick</Button>
                    <Button v-else size="sm" variant="outline" class="h-7" @click="open(p.thread)">Answer</Button>
                  </div>
                </template>
              </template>
              <ThreadLink :id="p.thread" :active="thread === p.thread" @open="open(p.thread)" />
            </div>
          </AgentMessage>
        </template>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-5 left-auto size-8 translate-x-0 rounded-md" /></template>
    </Conversation>
    <div :style="{ paddingRight: `${box?.gutter ?? 0}px` }"><div :class="[column, 'pb-3']"><Composer :key="project" :project="project" placeholder="Message the project" /></div></div>
  </section>
</template>
