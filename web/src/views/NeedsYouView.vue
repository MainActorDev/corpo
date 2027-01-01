<script setup lang="ts">
import type { QuestionsAnswer } from '../../../server/src/api-types.ts'
import { CheckCircleIcon } from '@lucide/vue'
import { useTitle } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useAnswer } from '../state/live'
import Loading from '../parts/Loading.vue'
import NeedsList from '../parts/NeedsList.vue'
import PageBar from '../shell/PageBar.vue'

const answer = useAnswer<QuestionsAnswer>('/api/questions')
const open = computed(() => answer.data ? answer.data.questions.length + answer.data.paused.length : 0)
const heading = ref<HTMLElement | null>(null)
useTitle(() => `${open.value ? `(${open.value}) ` : ''}Needs you - Corpo`)
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 ref="heading" tabindex="-1" class="font-semibold text-sm outline-none">Needs you</h1><span v-if="answer.data" class="data text-muted-foreground">{{ open }}</span></PageBar>
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto">
      <NeedsList :answer="answer.data" class="[&>*]:border-b" @reload="answer.reload" @answered="heading?.focus()" />
      <div v-if="!open" class="flex items-center gap-2 px-4 py-4 text-[13px] text-muted-foreground" data-nothing><CheckCircleIcon class="size-4 text-ok" />Nothing needs you right now</div>
    </div>
  </main>
</template>
