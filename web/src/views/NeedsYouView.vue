<script setup lang="ts">
import type { QuestionsAnswer } from '../../../server/src/api-types.ts'
import { CheckCircleIcon } from '@lucide/vue'
import { useTitle } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useAnswer } from '../state/live'
import Loading from '../parts/Loading.vue'
import QuestionCard from '../parts/QuestionCard.vue'
import PageBar from '../shell/PageBar.vue'

const answer = useAnswer<QuestionsAnswer>('/api/questions')
const open = computed(() => answer.data?.questions ?? [])
/** Questions that somebody else answered first. They stay named here until the page is left. */
const late = ref<string[]>([])
useTitle(() => `${open.value.length ? `(${open.value.length}) ` : ''}Needs you - Corpo`)
function onLate(text: string) {
  late.value.push(text)
  answer.reload()
}
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">Needs you</h1><span v-if="answer.data" class="data text-muted-foreground">{{ open.length }}</span></PageBar>
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto">
      <div v-if="late.length" role="status" class="border-b px-4 py-2 text-[13px] text-muted-foreground" data-late><p v-for="(t, i) in late" :key="i"><span class="text-foreground">This was already answered:</span> {{ t }}</p></div>
      <div v-if="open.length" class="divide-y border-b"><QuestionCard v-for="q in open" :key="q.id" :question="q" @late="onLate(q.text)" /></div>
      <div v-else class="flex items-center gap-2 px-4 py-4 text-[13px] text-muted-foreground" data-nothing><CheckCircleIcon class="size-4 text-ok" />Nothing needs you right now</div>
    </div>
  </main>
</template>
