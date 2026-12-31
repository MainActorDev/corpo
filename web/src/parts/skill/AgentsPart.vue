<script setup lang="ts">
import type { SkillAnswer } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import Head from '../Head.vue'
import RoleMark from '../RoleMark.vue'
import SavedUse from './SavedUse.vue'

/** Every agent that can have this skill. The Coordinator has none. */
const props = defineProps<{ answer: SkillAnswer }>()
const s = computed(() => props.answer.skill)
const on = computed(() => s.value.agents.filter(a => a.on).length)
</script>

<template>
  <section data-name="Agents">
    <Head title="Agents" as="h3" :count="`${on} of ${s.agents.length}`" />
    <p v-if="!on" class="px-4 pb-2.5 text-[13px] text-muted-foreground" data-unused>No agent uses it yet. Switch it on for the agents that need it.</p>
    <ul class="divide-y divide-border/60 border-y">
      <SavedUse v-for="a in s.agents" :key="a.id" :skill-id="s.id" :agent-id="a.id" :answer="answer" :use="a" :name="a.name" :to="`/company/${a.id}`" :settings="s.settings" :label="`Let the ${a.name} use ${s.name}`"><template #mark><RoleMark :name="a.name" /></template></SavedUse>
    </ul>
    <p class="px-4 py-2.5 text-muted-foreground text-xs">When it fits: the agent reads the description and opens the skill itself. Always: the whole text is in its instructions. Changes count for tasks that start after them.</p>
  </section>
</template>
