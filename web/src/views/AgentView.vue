<script setup lang="ts">
import type { AgentAnswer } from '../../../server/src/api-types.ts'
import { useTitle } from '@vueuse/core'
import { computed } from 'vue'
import { useAnswer } from '../state/live'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import BackBar from '../shell/BackBar.vue'
import AgentProfile from './agent/AgentProfile.vue'

const props = defineProps<{ agent: string }>()
const answer = useAnswer<AgentAnswer>(() => `/api/agents/${encodeURIComponent(props.agent)}`)
/** Also when somebody removed it while this page was open. */
const missing = computed(() => answer.problem?.code === 'not_found' || answer.problem?.code === 'bad_input')
const name = computed(() => missing.value ? undefined : answer.data?.agent.name)
useTitle(() => `${name.value ?? 'Agent'} - Corpo`)
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="name ?? 'Agent'" back="/company" back-name="Back to Company" />
    <NotFound v-if="missing" class="flex-1" what="There is no such agent." to="/company" back="Open Company" />
    <Loading v-else-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <AgentProfile v-else :key="agent" :answer="answer.data" class="min-h-0 flex-1" @reload="answer.reload" />
  </main>
</template>
