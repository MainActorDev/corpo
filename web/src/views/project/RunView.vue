<script setup lang="ts">
import type { AgentInfo, ProjectAnswer, Step, ThreadAnswer } from '../../../../server/src/api-types.ts'
import { ArrowRightIcon } from '@lucide/vue'
import { computed, nextTick, reactive, ref } from 'vue'
import { elapsed, ended, span } from '../../state/format'
import { listed } from '../../state/skills'
import { isCall, placed } from '../../state/steps'
import { Conversation, ConversationScrollButton } from '../../elements/conversation'
import QuestionCard from '../../parts/QuestionCard.vue'
import RoleMark from '../../parts/RoleMark.vue'
import FileRow from '../../parts/run/FileRow.vue'
import RunFacts from '../../parts/run/RunFacts.vue'
import RunTrace from '../../parts/run/RunTrace.vue'
import StepRow from '../../parts/run/StepRow.vue'
import Segments from '../../parts/Segments.vue'
import SkillLine from '../../parts/skill/SkillLine.vue'
import WebMark from '../../parts/WebMark.vue'
import YouMessage from '../../parts/YouMessage.vue'

/** A thread as the run behind it: what it does now, where the time went, every step, and how it ended. */
const props = defineProps<{ answer: ThreadAnswer & { task: NonNullable<ThreadAnswer['task']> }, project: ProjectAnswer | null, path: string, late: string }>()
const emit = defineEmits<{ late: [question: string] }>()
const task = computed(() => props.answer.task)
const box = ref<InstanceType<typeof Conversation> | null>(null)
const all = computed(() => placed(props.answer.steps))
const fileTools = ['list_files', 'read_file', 'write_file', 'save_direction']
const has: Record<string, (s: Step) => boolean> = {
  all: () => true,
  model: s => s.kind === 'model',
  files: s => s.kind === 'tool' && fileTools.includes(s.tool ?? ''),
  failed: s => s.state === 'failed',
}
const labels = { all: 'All', model: 'Model', files: 'Files', failed: 'Failed' }
type Kind = keyof typeof labels
const amount = (k: string) => all.value.filter(p => has[k]!(p.step)).length
const kinds = computed(() => (Object.keys(labels) as Kind[]).filter(k => k === 'all' || amount(k)).map(k => [k, labels[k]] as const))
const kind = ref<Kind>('all')
const models = computed(() => new Set(all.value.flatMap(p => p.step.model ?? [])).size > 1)
const steps = computed(() => all.value.filter(p => has[kind.value]!(p.step)))
const used = computed(() => elapsed(task.value))
const tools = computed(() => Math.min(used.value, all.value.filter(p => isCall(p.step)).reduce((n, p) => n + (p.ms ?? 0), 0)))
const opened = reactive<Record<string, boolean>>({})
function toggle(id: string, open: boolean) {
  box.value?.hold()
  opened[id] = open
}

const agentOf = (threadId: string): AgentInfo | undefined => props.project?.threads.find(t => t.id === threadId)?.task?.agent
/** The agents that already received files of this task. */
const given = computed(() => (props.project?.threads ?? []).flatMap(t => t.task?.waitsFor.some(w => w.taskId === task.value.id && w.arrived) ? [t.task.agent] : []))
const waits = computed(() => task.value.waitsFor.filter(w => !w.arrived))

/** A skill in the instructions is never opened, so without this line it would seem that it was not used. */
const always = computed(() => {
  const all = task.value.skills.filter(s => s.use === 'always')
  return all.length ? `Always in its instructions: ${all.map(s => `${s.name}, version ${s.version}`).join('; ')}.` : ''
})
const unopened = computed(() => {
  const fits = task.value.skills.filter(s => s.use === 'fits')
  return ended(task.value.state) && fits.length && !fits.some(s => s.opened) ? `No skill was opened. It could have opened ${listed(fits.map(s => s.name))}.` : ''
})

async function show(id: string) {
  kind.value = 'all'
  toggle(id, true)
  await nextTick()
  const row = box.value?.box?.querySelector<HTMLElement>(`[data-step="${id}"]`)
  row?.scrollIntoView({ block: 'center' })
  row?.querySelector('button')?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="flex h-full flex-col">
    <RunFacts :task="task" :steps="answer.steps" class="max-md:hidden" />
    <RunTrace v-if="all.length" :steps="all" :elapsed="used" class="border-b max-md:hidden" @show="show" />
    <Conversation ref="box" :aria-label="`Steps of ${answer.thread.title}`">
      <RunFacts :task="task" :steps="answer.steps" class="md:hidden" />
      <RunTrace v-if="all.length" :steps="all" :elapsed="used" class="border-b md:hidden" @show="show" />
      <div class="sticky top-0 z-10 flex h-9 items-center border-b bg-background px-2.5 max-md:h-11 max-md:overflow-x-auto max-md:px-1">
        <Segments v-model="kind" label="Show steps" class="shrink-0" :options="kinds"><template #default="{ id }"><span :class="['data', id === 'failed' ? 'text-bad' : 'text-muted-foreground']">{{ amount(id) }}</span></template></Segments>
        <p class="data ml-auto flex shrink-0 items-center gap-3 pr-1.5 text-muted-foreground max-md:hidden" aria-label="Where the time went"><span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 bg-foreground/[0.14]" />model {{ span(used - tools) }}</span><span class="flex items-center gap-1.5"><span class="h-2.5 w-[3px] bg-foreground/55" />tools {{ span(tools) }}</span></p>
      </div>
      <div v-if="kind === 'all'" class="border-b px-4 py-2.5 max-md:px-3" data-name="Task">
        <p class="whitespace-pre-wrap text-sm leading-5 [overflow-wrap:anywhere]">{{ task.instructions }}</p>
        <p v-for="i in answer.inputs" :key="i.versionId" class="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground text-xs" data-input>
          <template v-if="agentOf(i.fromThreadId)"><RoleMark :name="agentOf(i.fromThreadId)!.name" class="size-4" /><ArrowRightIcon class="size-3" /></template><RoleMark :name="task.agent.name" class="size-4" />
          <span>got</span><RouterLink :to="{ path, query: { file: i.versionId } }" class="data tap open inline-flex items-center text-foreground">{{ i.path }}</RouterLink><span>version <span class="data">{{ i.version }}</span><template v-if="agentOf(i.fromThreadId)"> from {{ agentOf(i.fromThreadId)!.name }}</template></span><WebMark v-if="i.untrusted" />
        </p>
        <p v-for="w in waits" :key="w.taskId" class="mt-1 text-muted-foreground text-xs">Files of "{{ w.title }}" {{ w.state === 'stopped' ? 'will not come, because that task was stopped' : 'have not come yet' }}</p>
      </div>
      <div class="divide-y divide-border/60 pb-2" data-steps><SkillLine v-if="kind === 'all' && always" :text="always" :at="0" /><StepRow v-for="p in steps" :key="p.step.id" :placed="p" :thread="path" :models="models" :open="opened[p.step.id] ?? false" @update:open="v => toggle(p.step.id, v)" /><SkillLine v-if="kind === 'all' && unopened" :text="unopened" :at="used" /></div>
      <div v-if="answer.files.length || answer.posts.length || answer.question || late" class="space-y-4 border-t bg-inset px-4 py-4 max-md:px-3" data-name="Outcome">
        <div v-if="answer.files.length" class="divide-y overflow-hidden rounded-md border bg-card" data-files><FileRow v-for="f in answer.files" :key="f.versionId" :file="f" :thread="path" :by="task.agent" :given="given" /></div>
        <YouMessage v-for="p in answer.posts" :key="p.id" :post="p" in-thread />
        <QuestionCard v-if="answer.question" :key="answer.question.id" :question="answer.question" plain @late="emit('late', answer.question.text)" />
        <p v-if="late" role="status" class="text-[13px] text-muted-foreground" data-late><span class="text-foreground">This was already answered:</span> {{ late }}</p>
      </div>
      <template #overlay><ConversationScrollButton class="right-4 left-auto size-8 translate-x-0 rounded-md" /></template>
    </Conversation>
  </div>
</template>
