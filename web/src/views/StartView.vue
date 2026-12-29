<script setup lang="ts">
import type { QuestionsAnswer } from '../../../server/src/api-types.ts'
import { watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAnswer } from '../state/live'
import Loading from '../parts/Loading.vue'
import PageBar from '../shell/PageBar.vue'

/** The start page is the open questions when there are any, else the projects. */
const router = useRouter()
const answer = useAnswer<QuestionsAnswer>('/api/questions')
watch(() => answer.data, d => d && void router.replace(d.questions.length ? '/needs' : '/projects'), { immediate: true })
</script>

<template>
  <main class="flex flex-col"><PageBar><h1 class="font-semibold text-sm">Corpo</h1></PageBar><Loading :problem="answer.problem" @retry="answer.reload" /></main>
</template>
