<script setup lang="ts">
import type { QuestionsAnswer } from '../../../server/src/api-types.ts'
import { ref } from 'vue'
import PausedCard from './PausedCard.vue'
import QuestionCard from './QuestionCard.vue'

/** All that needs the owner, the same on Home and on Needs you. `answered`: the card that had the focus goes away. */
defineProps<{ answer: QuestionsAnswer }>()
const emit = defineEmits<{ reload: [], answered: [] }>()
/** Questions that somebody else answered first. They stay named here until the page is left. */
const late = ref<string[]>([])
function onLate(text: string) {
  late.value.push(text)
  emit('reload')
}
</script>

<template>
  <div>
    <div v-if="late.length" role="status" class="px-4 py-2 text-[13px] text-muted-foreground" data-late><p v-for="(t, i) in late" :key="i"><span class="text-foreground">This was already answered:</span> {{ t }}</p></div>
    <div v-if="answer.questions.length || answer.paused.length" class="divide-y">
      <PausedCard v-for="p in answer.paused" :key="p.id" :paused="p" />
      <QuestionCard v-for="q in answer.questions" :key="q.id" :question="q" @late="onLate(q.text)" @answered="emit('answered')" />
    </div>
  </div>
</template>
