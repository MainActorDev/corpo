<script setup lang="ts">
import type { AnswerAnswer, ProjectsAnswer, QuestionInfo } from '../../../server/src/api-types.ts'
import { AlertCircleIcon, CheckIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, ref } from 'vue'
import { past } from '../state/format'
import { changed, useAnswer } from '../state/live'
import { useSending, useTyped } from '../state/sending'
import DecisionNeed from './DecisionNeed.vue'
import RoleMark from './RoleMark.vue'
import CopyText from './run/CopyText.vue'

/** One open question, the same on Needs you and in its thread. `plain` is the form inside the thread, `short` the one on Home: there the field for an own answer opens with a button. */
const props = defineProps<{ question: QuestionInfo, plain?: boolean, short?: boolean }>()
const emit = defineEmits<{ late: [], answered: [] }>()
const name = computed(() => `answer:${props.question.id}`)
const own = useTyped(name)
const { busy, problem, send } = useSending(name)
/** What was answered. Shown until the server's own state takes the card away. */
const given = ref('')
const trying = ref('')
const writing = ref(false)
const field = ref<{ $el: HTMLElement } | null>(null)
async function write() {
  writing.value = true
  await nextTick()
  field.value?.$el.focus()
}
const label = (id: string) => props.question.choices.find(c => c.id === id)?.label ?? id
const freely = computed(() => props.question.kind === 'agent')
/** These are solved at the provider, not by an answer. */
const needsModel = computed(() => props.question.kind === 'engine' && ['no_model', 'key', 'credit'].includes(props.question.reason))
/** The page camera is started on the server. The commands stand in the words of the question, and here they can be copied. */
const commands = computed(() => props.question.kind === 'engine' && props.question.reason === 'camera' ? [...props.question.text.matchAll(/"((?:pnpm|docker) [^"]+)"/g)].map(m => m[1]!) : [])
/** A question of the coordinator belongs to the project chat, which is not a thread of its own. */
const projects = useAnswer<ProjectsAnswer>(() => props.plain ? null : '/api/projects')
const place = computed(() => {
  const { projectId, threadId } = props.question
  const inChat = projects.data?.projects.some(p => p.id === projectId && p.chatThreadId === threadId)
  return `/projects/${projectId}${inChat ? '' : `/${threadId}`}`
})

async function answer(value: string) {
  const text = value.trim()
  if (!text || given.value)
    return
  if (!busy.value)
    trying.value = text
  const { id, projectId, threadId } = props.question
  const done = await send<AnswerAnswer>(`/api/questions/${id}/answer`, { answer: text })
  if (done) {
    given.value = label(text)
    own.value = ''
    changed(['/api/questions', '/api/home', '/api/projects', `/api/projects/${projectId}`, `/api/threads/${threadId}`], done.asOf)
    emit('answered')
  }
  else if (problem.value?.code === 'already_answered') {
    own.value = ''
    emit('late')
  }
}
</script>

<template>
  <DecisionNeed v-if="question.decision" :question="question" :decision="question.decision" :plain="plain" :short="short" />
  <article v-else :class="plain ? 'rounded-md border border-ask/50 bg-card p-3' : short ? 'flex flex-col px-4 py-3' : 'flex flex-col p-4'" :data-need="question.id" :role="plain ? 'group' : undefined" :aria-label="plain ? 'Open question' : undefined">
    <div class="flex items-center gap-3">
      <RoleMark v-if="!plain" :name="question.agent.name" :class="short ? 'size-6 self-start' : 'size-8'" />
      <div class="flex-1">
        <h3 :class="['whitespace-pre-wrap font-semibold leading-5 [overflow-wrap:anywhere]', short ? 'line-clamp-4 text-sm' : 'text-balance text-base']">{{ question.text }}</h3>
        <p class="data mt-0.5 flex flex-wrap items-center gap-x-3 text-muted-foreground"><template v-if="!plain"><span class="font-sans">{{ question.agent.name }}</span><RouterLink :to="place" :class="['open tap inline-flex items-center font-sans text-foreground', short && 'line-clamp-2']">{{ question.threadTitle }}</RouterLink></template><span>asked {{ past(question.createdAt) }}</span></p>
      </div>
    </div>
    <p v-if="given" role="status" class="mt-3 flex items-center gap-1.5 text-[13px]" data-given><CheckIcon class="size-4 shrink-0 text-ok" /><span class="[overflow-wrap:anywhere]"><span class="font-medium">You answered:</span> {{ given }}</span></p>
    <template v-else>
      <p v-if="commands.length" class="mt-2 flex flex-wrap gap-x-5 text-[13px]" data-commands><CopyText v-for="c in commands" :key="c" :text="c" what="the command" /></p>
      <div v-if="question.choices.length" :class="['flex flex-wrap gap-2', short ? 'mt-2.5 pl-9 max-md:pl-0' : 'mt-3']" role="group" aria-label="Choices">
        <Button v-for="(c, i) in question.choices" :key="c.id" class="h-auto min-h-8 max-w-full whitespace-normal py-1 text-left [overflow-wrap:anywhere]" :variant="!freely && i ? 'ghost' : plain && !freely ? 'default' : 'outline'" :disabled="busy" @click="answer(c.id)">{{ c.label }}</Button>
        <Button v-if="short && freely && !writing && !own" variant="ghost" data-write @click="write">Write an answer</Button>
        <Button v-if="needsModel" variant="outline" as-child><RouterLink to="/settings/models" data-to-models>Open AI models</RouterLink></Button>
      </div>
      <form v-if="freely && (!short || writing || own || !question.choices.length)" :class="short && 'md:pl-9'" class="mt-3 flex items-end gap-2 max-md:flex-col max-md:items-stretch" @submit.prevent="answer(own)">
        <Textarea ref="field" v-model="own" maxlength="20000" class="min-h-8 flex-1 py-1.5 max-md:flex-none text-[13px] shadow-none max-md:min-h-11 max-md:text-base" :placeholder="question.choices.length ? 'Or answer in your own words' : 'Your answer'" :aria-label="question.choices.length ? 'Answer in your own words' : 'Your answer'" />
        <Button type="submit" variant="outline" :disabled="busy || !own.trim()">Send answer</Button>
      </form>
      <p v-if="problem" role="alert" class="mt-2 flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" /><span class="flex-1">{{ problem.message }}</span><Button size="sm" variant="outline" class="text-foreground" :disabled="busy" @click="answer(trying)">Try again</Button></p>
    </template>
  </article>
</template>
