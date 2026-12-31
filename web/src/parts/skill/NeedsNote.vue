<script setup lang="ts">
import type { SkillNeed } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { listed, programsOf, toolsOf } from '../../state/skills'

/** What the skill wants and Corpo cannot do. It blocks nothing. */
const props = defineProps<{ needs: SkillNeed[] }>()
const MOST = 5
const programs = computed(() => programsOf(props.needs))
const tools = computed(() => toolsOf(props.needs))
</script>

<template>
  <section class="border-b bg-ask/[0.06] px-4 py-3" data-needs>
    <h3 class="font-semibold text-sm">Corpo cannot do this yet</h3>
    <p v-if="programs.length" class="mt-0.5 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">It wants to run <template v-for="(p, i) in programs.slice(0, MOST)" :key="p.path!">{{ i ? ', ' : '' }}<span class="data">{{ p.path }}</span> with {{ p.name }}</template>{{ programs.length > MOST ? ` and ${programs.length - MOST} more` : '' }}. Agents can read the {{ programs.length === 1 ? 'file' : 'files' }}, but not run {{ programs.length === 1 ? 'it' : 'them' }}. They are told so.</p>
    <p v-if="tools.length" class="mt-0.5 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">It asks for {{ tools.length === 1 ? 'a tool' : 'tools' }} that Corpo does not have: {{ listed(tools, MOST) }}. Agents are told so.</p>
  </section>
</template>
