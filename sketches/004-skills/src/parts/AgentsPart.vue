<script setup lang="ts">
import type { Skill, Use } from '../skills'
import Head from '@web/parts/Head.vue'
import RoleMark from '@web/parts/RoleMark.vue'
import { reactive } from 'vue'
import { canLearn } from '../server'
import { nowOf, setUse, usedBy, useOf } from '../skills'
import UseRow from './UseRow.vue'

/** Every agent that can have this skill. The Coordinator has none. */
const props = defineProps<{ skill: Skill, unfolded?: boolean }>()
const problems = reactive<Record<string, string>>({})
const change = (agent: string, c: Partial<Use>) => { problems[agent] = setUse(props.skill, agent, c) }
</script>

<template>
  <section data-name="Agents">
    <Head title="Agents" as="h3" :count="`${usedBy(skill).length} of ${canLearn().length}`" />
    <p v-if="!usedBy(skill).length" class="px-4 pb-2.5 text-[13px] text-muted-foreground" data-unused>No agent uses it yet. Switch it on for the agents that need it.</p>
    <ul class="divide-y divide-border/60 border-y">
      <UseRow v-for="a in canLearn()" :key="`${skill.id} ${a.id}`" :name="a.name" :to="`/company/${a.id}`" :use="useOf(skill, a.id)" :form="nowOf(skill).form" :label="`Let the ${a.name} use ${skill.name}`" :unfolded="unfolded" :problem="problems[a.id]" @change="c => change(a.id, c)"><template #mark><RoleMark :name="a.name" /></template></UseRow>
    </ul>
    <p class="px-4 py-2.5 text-muted-foreground text-xs">When it fits: the agent reads the description and opens the skill itself. Always: the whole text is in its instructions. Changes count for tasks that start after them.</p>
  </section>
</template>
