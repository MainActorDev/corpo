<script setup lang="ts">
import type { DecisionAnswer, QuestionsAnswer, RequestsAnswer } from '../../../../server/src/api-types.ts'
import { CheckCircleIcon, PauseCircleIcon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { statusOf } from '../../state/format'
import { useAnswer } from '../../state/live'
import Failed from '../../parts/Failed.vue'
import PageFrame from '../../parts/PageFrame.vue'
import RoleMark from '../../parts/RoleMark.vue'
import Segments from '../../parts/Segments.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import type { Problem } from '../../state/api'
import Rounds from './Rounds.vue'

/** After the answer: what was decided and what happens next. */
const props = defineProps<{ answer: DecisionAnswer, late: boolean, problem: Problem | null, busy: boolean }>()
const emit = defineEmits<{ undo: [] }>()
const view = defineModel<'laptop' | 'phone'>('view', { required: true })
const d = computed(() => props.answer.decision)
const pick = computed(() => d.value.answer?.pick)
const picked = computed(() => pick.value === 'A' ? d.value.directions[0] : pick.value === 'B' ? d.value.directions[1] : undefined)
const only = ref<'A' | 'B'>('A')
/** After "neither" or a stop both pages can still be read, one at a time. */
const shown = computed(() => picked.value ?? d.value.directions[only.value === 'A' ? 0 : 1])
const project = computed(() => `/projects/${props.answer.project.id}`)
const thread = computed(() => `${project.value}/${props.answer.thread.id}`)

const questions = useAnswer<QuestionsAnswer>(() => pick.value === 'neither' ? '/api/questions' : null)
/** The next round, once the Designer asks again. */
const newer = computed(() => questions.data?.questions.find(q => q.taskId === props.answer.task.id && q.decision && q.decision.round > d.value.round))
const drawing = computed(() => !newer.value && !['done', 'stopped'].includes(props.answer.task.state))
const title = computed(() => picked.value ? `You picked ${pick.value}` : pick.value !== 'neither' ? 'This question was closed' : newer.value ? 'Two new directions are ready' : drawing.value ? 'Two new directions are on the way' : 'You asked for two new directions')

const requests = useAnswer<RequestsAnswer>(() => picked.value && !d.value.canUndo ? `/api${project.value}/requests` : null)
const got = computed(() => props.answer.next.filter(n => n.received))
/** Why the pick stays, in the same words as the server. */
const stays = computed(() => {
  if (!picked.value || d.value.canUndo)
    return ''
  if (got.value.length)
    return `The picked page was already handed on to ${got.value.map(n => `"${n.title}"`).join(', ')}, so the pick cannot be undone. Write in the project chat what should change.`
  if (requests.data?.requests.find(r => r.id === props.answer.task.requestId)?.state === 'stopped')
    return 'The request of this pick was stopped, so the pick cannot be undone. Write in the project chat what should happen.'
  return 'The next step has already started, so the pick cannot be undone. Write in the project chat what should change.'
})
const says = computed(() => picked.value ? 'Only this page is handed on. The other one stays in the files.' : pick.value !== 'neither' ? 'The task was stopped before you picked.'
  : newer.value ? 'The Designer drew them from your feedback and asks you again.' : drawing.value ? 'The Designer has your feedback and more time. Then it asks you again.' : 'The Designer had your feedback.')
</script>

<template>
  <main class="flex flex-col" data-decided>
    <div class="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
      <div class="flex-1 bg-inset p-6 max-lg:flex-none max-md:p-3">
        <div class="flex h-full flex-col overflow-hidden rounded-md border bg-card max-lg:h-[60vh]">
          <div class="flex min-h-9 flex-wrap items-center gap-x-4 border-b px-3 max-md:px-1">
            <Segments v-if="!picked" v-model="only" label="Direction" :options="[['A', 'A'], ['B', 'B']]" />
            <span class="data min-w-24 flex-1 truncate max-md:pl-2">{{ shown.path }}</span><span class="data text-muted-foreground max-md:hidden">{{ shown.lines }} lines</span>
            <Segments v-model="view" label="Screen" :options="[['laptop', 'Laptop'], ['phone', 'Phone']]" />
          </div>
          <div class="min-h-0 flex-1"><PageFrame :key="shown.versionId" :version-id="shown.versionId" :view="view" :title="`Page ${shown.letter}, ${shown.name}`" :pictures="shown.pictures" /></div>
        </div>
      </div>
      <aside class="w-104 shrink-0 overflow-y-auto border-l max-lg:w-full max-lg:overflow-visible max-lg:border-t max-lg:border-l-0">
        <div class="border-b px-5 py-5">
          <h1 tabindex="-1" data-title class="flex items-center gap-2.5 text-balance font-semibold text-xl tracking-tight outline-none"><component :is="picked ? CheckCircleIcon : pick === 'neither' ? RefreshCwIcon : PauseCircleIcon" :class="['size-5 shrink-0', picked ? 'text-ok' : 'text-muted-foreground']" />{{ title }}</h1>
          <p v-if="late" role="status" class="mt-2 text-[13px] leading-5" data-late>This was already answered in another tab.</p>
          <p class="mt-2 text-[13px] text-muted-foreground leading-5" data-says>{{ says }}</p>
          <p v-if="d.answer?.feedback" class="mt-3 whitespace-pre-wrap rounded-md border bg-card px-3 py-2 text-[13px] leading-5 [overflow-wrap:anywhere]" data-feedback>{{ d.answer.feedback }}</p>
        </div>
        <RouterLink v-for="n in answer.next" :key="n.taskId" :to="`${project}/${n.threadId}`" class="flex min-h-13 items-center gap-3 border-b px-5 text-[13px] outline-none hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" data-next><RoleMark :name="n.agent.name" class="size-7" /><span class="flex-1"><span class="block truncate font-medium">{{ n.title }}</span><span class="block text-muted-foreground text-xs">{{ n.agent.name }}, {{ n.received ? 'has the page' : 'waits for the page' }}</span></span><StatusLabel :status="statusOf[n.state]" /></RouterLink>
        <div class="flex flex-wrap gap-2 px-5 py-4">
          <Button v-if="newer" as-child><RouterLink :to="`${project}/decide/${newer.id}`" data-newer>Compare the new pages</RouterLink></Button>
          <Button v-else as-child><RouterLink :to="project">Back to the project</RouterLink></Button>
          <Button variant="outline" as-child><RouterLink :to="thread">Open the thread</RouterLink></Button>
          <Button v-if="picked && d.canUndo" variant="ghost" :disabled="busy" data-undo @click="emit('undo')">Undo</Button>
          <p v-if="stays" class="basis-full text-[13px] text-muted-foreground leading-5" data-stays>{{ stays }}</p>
          <Failed class="basis-full" :problem="problem" :busy="busy" @again="emit('undo')" />
        </div>
        <div v-if="answer.earlier.length || answer.undone.length" class="border-t"><Rounds :answer="answer" /></div>
      </aside>
    </div>
  </main>
</template>
