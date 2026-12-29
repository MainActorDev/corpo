<script setup lang="ts">
import type { DocId, ThreadId } from '../../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Conversation, ConversationContent, ConversationScrollButton } from '../../elements/conversation'
import { Shimmer } from '../../elements/shimmer'
import { Suggestion } from '../../elements/suggestion'
import AgentMessage from '../../parts/AgentMessage.vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import Composer from '../../parts/Composer.vue'
import ExamplesFound from '../../parts/ExamplesFound.vue'
import LiveWork from '../../parts/LiveWork.vue'
import Preview from '../../parts/Preview.vue'
import Rule from '../../parts/Rule.vue'
import ThreadLink from '../../parts/ThreadLink.vue'
import YouMessage from '../../parts/YouMessage.vue'
import { frozen } from '../../size'
import { agents, asksYou, directions, doing, feeds, projectName, projects, question, send, team, threads } from '../../state'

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
const gap = ref(28)
const column = computed(() => ['mx-auto w-full px-4 md:px-6', props.thread ? 'max-w-[46rem]' : 'max-w-[56rem]'])
const unit = 'mt-2 space-y-0.5 rounded-xl bg-muted p-1.5'

const open = (id: ThreadId, doc?: DocId) => router.push({ path: `/projects/${props.project}/${id}`, query: doc ? { doc } : {} })
watch(() => feed.value.length, () => nextTick(() => box.value?.scrollToBottom()))
// A thin rest of a message under the header looks broken, so push it out of view.
onMounted(async () => {
  await nextTick()
  const el = box.value?.box
  if (!el || el.scrollHeight <= el.clientHeight)
    return
  const top = el.getBoundingClientRect().top
  const posts = [...el.querySelectorAll('[data-post]')].map(p => p.getBoundingClientRect())
  const cut = posts.findIndex(r => r.top < top && r.bottom > top)
  const rest = cut < 0 ? 0 : posts[cut]!.bottom - top + 4
  if (rest && rest < 110)
    gap.value += rest / Math.max(1, posts.length - 1 - cut)
  await nextTick()
  box.value?.scrollToBottom()
})
</script>

<template>
  <section class="flex flex-col" aria-label="Project chat">
    <Conversation ref="box" aria-label="Messages" :initial="feed.length ? 'bottom' : 'top'">
      <div v-if="!feed.length" class="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-6 px-5 py-10 text-center" data-name="Empty project">
        <div class="flex -space-x-3"><AgentPortrait v-for="a in members" :key="a" :agent="a" class="size-14 ring-4 ring-background" /></div>
        <template v-if="about?.goal">
          <div><h2 class="text-balance font-semibold text-2xl leading-tight tracking-tight">{{ about.goal }}</h2><p class="mt-2 text-muted-foreground">{{ members.length }} {{ members.length === 1 ? 'agent is' : 'agents are' }} ready. Each task stops after {{ about.limit }} min.</p></div>
          <div class="flex w-full items-center gap-4 rounded-xl bg-muted p-4 text-left max-sm:flex-wrap" data-first-step>
            <AgentPortrait :agent="first" class="size-12" /><p class="min-w-40 flex-1"><span class="block font-medium">First, get a plan</span><span class="block text-muted-foreground text-sm">The {{ agents[first].name }} splits the goal into tasks and asks you before work starts.</span></p>
            <Button @click="send(`@${agents[first].name} make a plan for this goal: ${about!.goal}`, [], project)">Ask for a plan</Button>
          </div>
        </template>
        <template v-else>
          <div><h2 class="font-semibold text-xl tracking-tight">{{ projectName(project) }} is empty</h2><p class="mt-1 text-muted-foreground">Say what you need. The Coordinator opens the threads.</p></div>
          <div class="flex flex-wrap justify-center gap-2"><Suggestion v-for="s in ['Find what is out of date', 'Write a plan first']" :key="s" :suggestion="s" @click="send(s, [], project)" /></div>
        </template>
      </div>
      <ConversationContent v-else :class="[column, 'py-6']" :style="{ gap: `${gap}px` }">
        <template v-for="(p, i) in feed" :key="i">
          <Rule v-if="p.kind === 'day'" data-post class="py-1 font-medium">{{ p.text }}</Rule>
          <YouMessage v-else-if="p.kind === 'you'" data-post :text="p.text" :files="p.files" :pending="p.pending" />
          <AgentMessage v-else-if="p.kind === 'say'" data-post :by="p.by" :time="p.time" :text="p.text" :stream="p.stream" />
          <AgentMessage v-else-if="p.kind === 'queue'" data-post :by="p.by" :time="p.time" :text="p.text">
            <div :class="[unit, 'divide-y']"><ThreadLink v-for="id in p.threads" :key="id" :id="id" :active="thread === id" :note="threads[id].status === 'waiting' ? threads[id].waitsFor : undefined" @open="open(id)" /></div>
          </AgentMessage>
          <AgentMessage v-else data-post :by="p.by" :time="threads[p.thread].status === 'done' ? threads[p.thread].time.includes(':') ? threads[p.thread].time : p.time : p.time" :text="threads[p.thread].status === 'needs' || threads[p.thread].status === 'done' ? (threads[p.thread].closing ?? p.text) : threads[p.thread].status === 'stopped' ? 'I ran out of time.' : undefined">
            <!-- One unit for each thread: what it made on top, the way in below. The open thread shows only the way in. -->
            <div :class="unit" :data-ask="asksYou(threads[p.thread]) || undefined">
              <template v-if="thread !== p.thread">
                <Preview v-if="threads[p.thread].status === 'done' && threads[p.thread].result" :doc="threads[p.thread].result!" :zoom="thread ? 600 : 760" :class="thread ? 'aspect-[2/1]' : 'aspect-[16/9]'" @open="open(p.thread, threads[p.thread].result)" />
                <template v-else-if="threads[p.thread].status === 'working'">
                  <p class="flex flex-wrap items-center justify-between gap-x-3 px-2.5 pt-1 pb-2 text-sm"><Shimmer as="span">{{ doing(threads[p.thread]) }}</Shimmer><span class="shrink-0 text-muted-foreground text-xs tabular-nums">{{ threads[p.thread].used }} min used, {{ threads[p.thread].limit }} min limit</span></p>
                  <LiveWork :thread="threads[p.thread]" class="h-56 rounded-lg bg-card shadow-sm ring-1 ring-border" />
                </template>
                <template v-else-if="asksYou(threads[p.thread])">
                  <div v-if="threads[p.thread].status === 'needs'" class="grid grid-cols-2 gap-1.5"><figure v-for="(d, k) in directions" :key="d.doc"><Preview :doc="d.doc" class="aspect-[4/3]" :data-to="`/projects/${project}/decide`" @open="router.push(`/projects/${project}/decide?view=${k}`)" /><figcaption class="truncate px-2.5 pt-2 text-sm"><span class="font-semibold">{{ k }}</span><span class="ml-2 text-muted-foreground">{{ d.name }}</span></figcaption></figure></div>
                  <div v-else-if="p.thread === 'examples'" class="rounded-lg bg-card p-4 shadow-sm ring-1 ring-border"><ExamplesFound :wide="!thread" /></div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-2.5 pt-3 pb-1.5">
                    <span class="min-w-40 flex-1 text-balance font-semibold text-base leading-snug tracking-tight">{{ question(threads[p.thread]) }}</span>
                    <Button v-if="threads[p.thread].status === 'needs'" :size="thread ? 'sm' : 'default'" :variant="thread ? 'outline' : 'default'" :data-to="`/projects/${project}/decide`" @click="router.push(`/projects/${project}/decide`)">Compare and pick</Button>
                    <Button v-else size="sm" variant="outline" class="bg-background" @click="open(p.thread)">Answer</Button>
                  </div>
                </template>
              </template>
              <ThreadLink :id="p.thread" :active="thread === p.thread" @open="open(p.thread)" />
            </div>
          </AgentMessage>
        </template>
      </ConversationContent>
      <template #overlay><ConversationScrollButton class="right-5 left-auto translate-x-0 shadow-md" /></template>
    </Conversation>
    <div :style="{ paddingRight: `${box?.gutter ?? 0}px` }"><div :class="[column, 'pb-4']"><Composer :key="project" :project="project" placeholder="Message the project" /></div></div>
  </section>
</template>
