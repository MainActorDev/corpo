<script setup lang="ts">
import type { ProjectAnswer, ThreadAnswer } from '../../../../server/src/api-types.ts'
import { ArrowLeftIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { ended, modelOf, statusOf, wordOf } from '../../state/format'
import { useAnswer } from '../../state/live'
import { Conversation } from '../../elements/conversation'
import Composer from '../../parts/Composer.vue'
import Loading from '../../parts/Loading.vue'
import NotFound from '../../parts/NotFound.vue'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import YouMessage from '../../parts/YouMessage.vue'
import { phone } from '../../size'
import FilePanel from './FilePanel.vue'
import NotStarted from './NotStarted.vue'
import RunView from './RunView.vue'

const props = defineProps<{ project: string, thread: string, file?: string, back?: boolean, about: ProjectAnswer | null }>()
const url = computed(() => `/api/threads/${encodeURIComponent(props.thread)}`)
const answer = useAnswer<ThreadAnswer>(url)
const a = computed(() => answer.data)
const task = computed(() => a.value?.task ?? null)
const close = computed(() => `/projects/${props.project}`)
const path = computed(() => `${close.value}/${props.thread}`)
const missing = computed(() => answer.problem?.code === 'not_found' || answer.problem?.code === 'bad_input' || !!a.value && (a.value.project.id !== props.project || a.value.thread.isProjectChat))
const open = computed(() => {
  if (!props.file || !a.value)
    return undefined
  const mine = a.value.files.find(f => f.versionId === props.file)
  const input = a.value.inputs.find(f => f.versionId === props.file)
  return mine ? { file: mine, by: task.value?.agent } : input ? { file: input, by: props.about?.threads.find(t => t.id === input.fromThreadId)?.task?.agent } : undefined
})
const name = computed(() => task.value?.agent.name ?? '')
const withTask = computed(() => a.value as ThreadAnswer & { task: NonNullable<ThreadAnswer['task']> })
/** The question somebody else answered first. */
const late = ref('')
function onLate(question: string) {
  late.value = question
  answer.reload()
}
useTitle(() => `${a.value?.thread.title ?? 'Thread'} - Corpo`)

const heading = ref<HTMLElement | null>(null)
const focusHeading = () => heading.value?.focus({ preventScroll: true })
onMounted(focusHeading)
// Into a file and back: the focus goes to its first button, and back to the link that opened it. A page that was opened at a file is left alone.
let entered = false
watch(a, () => entered = true, { flush: 'post' })
watch(() => open.value?.file.versionId, async (now, before) => {
  if (!entered)
    return
  await nextTick()
  if (now)
    return document.querySelector<HTMLElement>('[data-open-file] a')?.focus({ preventScroll: true })
  const link = before && document.querySelector<HTMLElement>(`[data-panel] a[href$="file=${CSS.escape(before)}"]`)
  if (link)
    link.focus({ preventScroll: true })
  else focusHeading()
})
// The button that was just used is gone after a stop or an answer, and the focus with it. The panel takes it back.
watch(() => [task.value?.state, a.value?.question?.id], () => setTimeout(() => {
  if (document.activeElement === document.body)
    focusHeading()
}, 300))
</script>

<template>
  <FilePanel v-if="open" :project="project" :file="open.file" :by="open.by" :thread="path" :close="close" />
  <section v-else class="flex h-full flex-col" :aria-label="a?.thread.title ?? 'Thread'" data-panel>
    <header class="flex min-h-12 shrink-0 items-center gap-2.5 border-b py-1.5 pr-2 pl-4 max-md:pl-3">
      <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" as-child><RouterLink :to="close" aria-label="Back to the project chat"><ArrowLeftIcon /></RouterLink></Button>
      <RoleMark v-if="name && !missing" :name="name" class="size-7" />
      <div class="flex-1">
        <h2 ref="heading" tabindex="-1" class="font-semibold text-sm leading-5 outline-none">{{ missing ? 'Thread' : a?.thread.title }}</h2>
        <p v-if="task && !missing" class="flex items-center gap-4 text-xs max-md:hidden"><span class="shrink-0 text-muted-foreground">{{ name }}</span><span v-if="task.state !== 'waiting'" class="data truncate text-muted-foreground" data-model-now>{{ modelOf(task) }}</span></p>
      </div>
      <StatusLabel v-if="task && !missing" :status="statusOf[task.state]" :word="wordOf(task)" class="pr-1" />
      <Button v-if="!back" variant="ghost" size="icon-sm" as-child><RouterLink :to="close" aria-label="Close thread"><XIcon /></RouterLink></Button>
    </header>
    <NotFound v-if="missing" class="flex-1" what="There is no such thread in this project." :to="close" back="Open the project chat" />
    <NotFound v-else-if="file && a" class="flex-1" what="This thread has no such file." :to="path" back="Back to the thread" />
    <Loading v-else-if="!a" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <template v-else>
      <p v-if="task && task.agentVersion !== null && task.agentVersion < task.agentVersionNow && !ended(task.state)" class="shrink-0 border-b px-4 py-1.5 text-muted-foreground text-xs max-md:px-3" data-old-instructions>Works with version {{ task.agentVersion }} of the instructions. The newest is {{ task.agentVersionNow }}. <RouterLink :to="`/company/${task.agent.id}`" class="open tap inline-flex items-center text-foreground">Open the {{ name }}</RouterLink></p>
      <NotStarted v-if="task?.state === 'waiting' && !task.waitsForCamera" :answer="withTask" class="min-h-0 flex-1" />
      <RunView v-else-if="task" :key="thread" :answer="withTask" :project="about" :path="path" :late="late" class="min-h-0 flex-1" @late="onLate" />
      <Conversation v-else :aria-label="a.thread.title"><div class="space-y-4 px-4 py-4"><YouMessage v-for="p in a.posts" :key="p.id" :post="p" /></div></Conversation>
      <div class="shrink-0 border-t px-3 py-2.5">
        <p v-if="task && ended(task.state)" class="flex min-h-8 items-center px-1 text-[13px] text-muted-foreground" data-finished>{{ task.state === 'done' ? 'This task is finished. Nobody reads new messages here.' : 'This task was stopped and is finished. Nobody reads new messages here.' }}</p>
        <Composer v-else :key="thread" :url="`${url}/posts`" :shows="[url]" slim :label="task ? `Message to the ${name}` : 'Message'" :placeholder="phone || !task ? 'Reply' : task.state === 'waiting' ? `Tell the ${name} before it starts` : `Reply to the ${name}`" />
      </div>
    </template>
  </section>
</template>
