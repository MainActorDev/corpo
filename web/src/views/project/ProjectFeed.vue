<script setup lang="ts">
import type { AgentInfo, PostInfo, PostsAnswer, ProjectAnswer, ThreadLine } from '../../../../server/src/api-types.ts'
import { computed, ref } from 'vue'
import { dayOf, timeOf } from '../../state/format'
import { useAnswer } from '../../state/live'
import { Conversation, ConversationContent, ConversationScrollButton } from '../../elements/conversation'
import AgentMessage from '../../parts/AgentMessage.vue'
import Composer from '../../parts/Composer.vue'
import Loading from '../../parts/Loading.vue'
import Rule from '../../parts/Rule.vue'
import YouMessage from '../../parts/YouMessage.vue'
import ThreadEntry from './ThreadEntry.vue'

const props = defineProps<{ about: ProjectAnswer, thread?: string }>()
const url = computed(() => `/api/projects/${props.about.project.id}/posts`)
const answer = useAnswer<PostsAnswer>(url)
const box = ref<InstanceType<typeof Conversation> | null>(null)
const column = computed(() => ['mx-auto w-full px-4', props.thread ? 'max-w-[46rem]' : 'max-w-[52rem]'])

type WithTask = ThreadLine & { task: NonNullable<ThreadLine['task']> }
type Item = { id: string, at: number } & ({ post: PostInfo } | { line: WithTask })
const feed = computed((): (Item & { day?: string })[] => {
  const threads = props.about.threads.filter((t): t is WithTask => t.task !== null)
  const all: Item[] = [
    ...threads.map(line => ({ id: line.id, at: line.createdAt, line })),
    ...(answer.data?.posts ?? []).map(post => ({ id: post.id, at: post.createdAt, post })),
  ].sort((a, b) => a.at - b.at)
  return all.map((x, i) => i && dayOf(all[i - 1]!.at) === dayOf(x.at) ? x : { ...x, day: dayOf(x.at) })
})
const givenBy = (taskId: string): AgentInfo[] => props.about.threads.flatMap(t => t.task?.waitsFor.some(w => w.taskId === taskId && w.arrived) ? [t.task.agent] : [])
</script>

<template>
  <section class="flex flex-col" aria-label="Project chat">
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <Conversation v-else ref="box" aria-label="Messages">
      <div v-if="!feed.length" class="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col justify-center px-4 py-10" data-name="Empty project">
        <h2 class="text-balance font-semibold text-lg leading-6 tracking-tight">{{ about.project.name }} is empty</h2>
        <p class="mt-1 text-[13px] text-muted-foreground">There are no threads yet.</p>
      </div>
      <ConversationContent v-else :class="[column, 'gap-5 py-4']">
        <template v-for="x in feed" :key="x.id">
          <Rule v-if="x.day" class="py-1 font-medium">{{ x.day }}</Rule>
          <ThreadEntry v-if="'line' in x" :project="about.project.id" :line="x.line" :active="thread === x.line.id" :given="givenBy(x.line.task.id)" />
          <YouMessage v-else-if="x.post.author === 'owner'" :post="x.post" />
          <AgentMessage v-else :name="x.post.agent?.name ?? 'Agent'" :time="timeOf(x.post.createdAt)" :text="x.post.text" />
        </template>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-5 left-auto size-8 translate-x-0 rounded-md" /></template>
    </Conversation>
    <div :style="{ paddingRight: `${box?.gutter ?? 0}px` }"><div :class="[column, 'pb-3']">
      <Composer :key="about.project.id" :url="url" :shows="[url]" placeholder="Message the project"><p class="mt-1.5 text-muted-foreground text-xs" data-reader>The coordinator reads your message. It gives the work to an agent, answers here or asks you.</p></Composer>
    </div></div>
  </section>
</template>
