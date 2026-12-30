<script setup lang="ts">
import type { AgentInfo, PostInfo, PostsAnswer, ProjectAnswer, RequestsAnswer, ThreadLine } from '../../../../server/src/api-types.ts'
import { computed, onMounted, ref, watch } from 'vue'
import { announce } from '../../state/announce'
import { dayOf, timeOf } from '../../state/format'
import { useAnswer } from '../../state/live'
import { Conversation, ConversationContent, ConversationScrollButton } from '../../elements/conversation'
import AgentMessage from '../../parts/AgentMessage.vue'
import Composer from '../../parts/Composer.vue'
import KeyCard from '../../parts/KeyCard.vue'
import Loading from '../../parts/Loading.vue'
import Rule from '../../parts/Rule.vue'
import YouMessage from '../../parts/YouMessage.vue'
import CoordinatorNow from './CoordinatorNow.vue'
import FinishedLine from './FinishedLine.vue'
import RequestBar from './RequestBar.vue'
import StepEntry from './StepEntry.vue'
import ThreadEntry from './ThreadEntry.vue'

const props = defineProps<{ about: ProjectAnswer, thread?: string }>()
const url = computed(() => `/api/projects/${props.about.project.id}/posts`)
const answer = useAnswer<PostsAnswer>(url)
const box = ref<InstanceType<typeof Conversation> | null>(null)
const section = ref<HTMLElement | null>(null)
const column = computed(() => ['mx-auto w-full px-4', props.thread ? 'max-w-[46rem]' : 'max-w-[52rem]'])
const coordinator = computed(() => props.about.coordinator)
/** The question that somebody else answered first. */
const late = ref('')

type WithTask = ThreadLine & { task: NonNullable<ThreadLine['task']> }
type Item = { id: string, at: number } & ({ post: PostInfo } | { line: WithTask })
const feed = computed((): (Item & { day?: string })[] => {
  const threads = props.about.threads.filter((t): t is WithTask => t.task !== null)
  const all: Item[] = [
    ...threads.map(line => ({ id: line.id, at: line.createdAt, line })),
    ...(answer.data?.posts ?? []).map(post => ({ id: post.id, at: post.createdAt, post })),
  ].sort((a, b) => a.at - b.at)
  // The coordinator says why and who works next in the same moment in which it starts them. Its message comes first.
  for (let i = 1; i < all.length; i++) {
    const x = all[i]!
    if (!('post' in x) || x.post.author !== 'agent' || x.post.finished || (x.post.decision && x.post.decision.kind !== 'step'))
      continue
    for (let k = i; k > 0 && 'line' in all[k - 1]! && x.at - all[k - 1]!.at < 1000; k--)
      [all[k - 1], all[k]] = [x, all[k - 1]!]
  }
  return all.map((x, i) => i && dayOf(all[i - 1]!.at) === dayOf(x.at) ? x : { ...x, day: dayOf(x.at) })
})
const requests = useAnswer<RequestsAnswer>(() => `/api/projects/${props.about.project.id}/requests`)
const open = computed(() => (requests.data?.requests ?? []).filter(r => r.state === 'open' || r.state === 'waiting'))
/** The steps of the coordinator, by their line in the chat. */
const stepOf = computed(() => new Map((requests.data?.requests ?? []).flatMap(r => r.decisions.flatMap(d => d.kind === 'step' && d.postId && d.tasks.length ? [[d.postId, d] as const] : []))))
/** What each finished task handed on. A task that ended twice, after a pick was taken back, counts with its last line. */
const resultOf = computed(() => new Map((answer.data?.posts ?? []).flatMap(p => p.finished ? [[p.finished.taskId, p.finished.files] as const] : [])))
const givenBy = (taskId: string): AgentInfo[] => props.about.threads.flatMap(t => t.task?.waitsFor.some(w => w.taskId === taskId && w.arrived) ? [t.task.agent] : [])
/** Whether the line under the box is still true: the last message had no reader. */
const unread = computed(() => answer.data?.posts.findLast(p => p.author === 'owner')?.delivery === 'none')
const reader = computed(() => coordinator.value?.state === 'needs_you' ? 'The coordinator waits for your answer above. New messages wait until then too.'
  : unread.value ? 'No coordinator read your last message.' : 'The coordinator reads your message. It gives the work to an agent, answers here or asks you.')

watch(() => answer.data, (now, before) => {
  if (now && before?.threadId === now.threadId)
    for (const p of now.posts) if (p.author === 'agent' && !before.posts.some(b => b.id === p.id)) announce(p.finished ? p.text : `${p.agent?.name ?? 'Agent'}: ${p.text}`)
})
watch(() => coordinator.value?.state, now => {
  if (now === 'working')
    announce('Coordinator is reading')
})
onMounted(() => {
  // A project that was just made opens with the box ready to write.
  if (!(history.state as { write?: boolean } | null)?.write)
    return
  history.replaceState({ ...history.state as object, write: undefined }, '')
  section.value?.querySelector<HTMLElement>('[data-composer] textarea')?.focus()
})
</script>

<template>
  <section ref="section" class="flex flex-col" aria-label="Project chat">
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <Conversation v-else ref="box" aria-label="Messages">
      <div v-if="!feed.length && !coordinator" class="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col justify-center px-4 py-10" data-name="Empty project">
        <h2 class="text-balance font-semibold text-lg leading-6 tracking-tight">{{ about.project.name }} is empty</h2>
        <p class="mt-1 text-[13px] text-muted-foreground">{{ about.project.goal ? 'Write in the box below what should happen first. The goal is known already.' : 'There are no threads yet.' }}</p>
        <p v-if="about.project.goal" class="mt-3 whitespace-pre-wrap rounded-md border bg-card px-3 py-2 text-sm leading-5 [overflow-wrap:anywhere]" data-goal>{{ about.project.goal }}</p>
      </div>
      <ConversationContent v-else :class="[column, 'gap-5 py-4']">
        <template v-for="x in feed" :key="x.id">
          <Rule v-if="x.day" class="py-1 font-medium">{{ x.day }}</Rule>
          <ThreadEntry v-if="'line' in x" :project="about.project.id" :line="x.line" :active="thread === x.line.id" :given="givenBy(x.line.task.id)" :result="resultOf.get(x.line.task.id)" />
          <YouMessage v-else-if="x.post.author === 'owner'" :post="x.post" />
          <FinishedLine v-else-if="x.post.finished" :project="about.project.id" :finished="x.post.finished" :time="timeOf(x.post.createdAt)" />
          <StepEntry v-else-if="stepOf.get(x.post.id)" :project="about.project.id" :step="stepOf.get(x.post.id)!" :name="x.post.agent?.name ?? 'Coordinator'" :time="timeOf(x.post.createdAt)" :threads="about.threads" :active="thread" />
          <AgentMessage v-else :name="x.post.agent?.name ?? 'Agent'" :time="timeOf(x.post.createdAt)" :text="x.post.text" data-post-by="agent" />
        </template>
        <CoordinatorNow v-if="coordinator" :coordinator="coordinator" @late="q => late = q" />
        <p v-if="late" role="status" class="text-[13px] text-muted-foreground" data-late><span class="text-foreground">This was already answered:</span> {{ late }}</p>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-5 left-auto size-8 translate-x-0 rounded-md" /></template>
    </Conversation>
    <div :style="{ paddingRight: `${box?.gutter ?? 0}px` }"><div :class="[column, 'pb-3']">
      <KeyCard class="mb-3" />
      <RequestBar v-for="r in open" :key="r.id" class="mb-2" :project="about.project.id" :request="r" />
      <Composer :key="about.project.id" :url="url" :shows="[url, `/api/projects/${about.project.id}`]" placeholder="Message the project"><p class="mt-1.5 text-muted-foreground text-xs" data-reader>{{ reader }}</p></Composer>
    </div></div>
  </section>
</template>
