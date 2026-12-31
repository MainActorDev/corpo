<script setup lang="ts">
import type { AgentUse, Read, SkillSetting } from '../../../../server/src/api-types.ts'
import { useSaved } from '../../state/saved'
import { useTouches } from '../../state/skills'
import UseRow from './UseRow.vue'

/** A row whose changes are saved at once. `answer` is what the page shows, and it says when a change has arrived there. */
const props = defineProps<{ skillId: string, agentId: string, answer: Read, use: AgentUse, name: string, sub?: string, to: string, settings: SkillSetting[], label: string }>()
const saved = useSaved<AgentUse>(`use-skill:${props.skillId}:${props.agentId}`, () => props.answer, () => ({ on: props.use.on, use: props.use.use, values: props.use.values }),
  use => [`/api/skills/${props.skillId}/agents/${props.agentId}`, use], useTouches(props.skillId, props.agentId), true)
const change = (c: Partial<AgentUse>) => saved.set({ ...saved.value.value, ...c })
</script>

<template>
  <UseRow :name="name" :sub="sub" :to="to" :use="saved.value.value" :settings="settings" :label="label" :problem="saved.problem.value" :busy="saved.busy.value" @change="change" @again="saved.again"><template #mark><slot name="mark" /></template></UseRow>
</template>
