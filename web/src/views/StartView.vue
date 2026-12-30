<script setup lang="ts">
import type { ModelsAnswer, QuestionsAnswer } from '../../../server/src/api-types.ts'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAnswer } from '../state/live'
import { noModel } from '../state/models'
import KeyCard from '../parts/KeyCard.vue'
import Loading from '../parts/Loading.vue'
import PageBar from '../shell/PageBar.vue'

/** The start page is the open questions when there are any, else the projects. Before all that comes the AI provider. */
const router = useRouter()
const answer = useAnswer<QuestionsAnswer>('/api/questions')
const models = useAnswer<ModelsAnswer>('/api/models')
const first = computed(() => models.data ? noModel(models.data) : undefined)
watch([() => answer.data, first], ([d, needsModel]) => d && needsModel === false && void router.replace(d.questions.length ? '/needs' : '/projects'), { immediate: true })
function reload() {
  answer.reload()
  models.reload()
}
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">Corpo</h1></PageBar>
    <div v-if="first" class="flex-1 overflow-y-auto"><div class="mx-auto w-full max-w-[52rem] px-4 py-4"><KeyCard /></div></div>
    <Loading v-else :problem="answer.problem ?? models.problem" @retry="reload" />
  </main>
</template>
