<script setup lang="ts">
import type { ProjectAnswer } from '../../../../server/src/api-types.ts'
import { useAnswer } from '../../state/live'
import type { QuestionsAnswer } from '../../../../server/src/api-types.ts'
import { LoaderIcon } from '../../elements/loader'
import AgentMessage from '../../parts/AgentMessage.vue'
import QuestionCard from '../../parts/QuestionCard.vue'

/** The coordinator at the end of the project chat: it reads, or it asks. It has no thread of its own. */
defineProps<{ coordinator: NonNullable<ProjectAnswer['coordinator']> }>()
const emit = defineEmits<{ late: [question: string] }>()
const questions = useAnswer<QuestionsAnswer>('/api/questions')
function onLate(text: string) {
  emit('late', text)
  questions.reload()
}
</script>

<template>
  <AgentMessage name="Coordinator" :data-coordinator="coordinator.state">
    <QuestionCard v-if="coordinator.question" :key="coordinator.question.id" class="mt-1" :question="coordinator.question" plain @late="onLate(coordinator.question.text)" />
    <p v-else class="flex min-h-6 items-center gap-2 text-muted-foreground text-sm" data-reading><span class="inline-flex shrink-0 animate-spin" aria-hidden="true"><LoaderIcon :size="14" /></span>{{ coordinator.state === 'working' ? 'Coordinator is reading' : 'Coordinator reads this next' }}</p>
  </AgentMessage>
</template>
