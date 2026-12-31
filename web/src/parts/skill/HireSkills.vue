<script setup lang="ts">
import type { AgentDetail, AgentUse } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { NO_USE } from '../../state/skills'
import Head from '../Head.vue'
import UseRow from './UseRow.vue'

/** What the new agent can use from its first task on. Nothing is sent before the hire. */
const uses = defineModel<Record<string, AgentUse>>({ required: true })
const props = defineProps<{ skills: AgentDetail['skills'] }>()
const ticked = computed(() => props.skills.filter(s => uses.value[s.id]?.on).length)
function change(id: string, c: Partial<AgentUse>) {
  const next = { ...NO_USE, ...uses.value[id], ...c }
  const { [id]: _, ...rest } = uses.value
  // Ticked and taken back is the same as never touched.
  uses.value = !next.on && next.use === 'fits' && !Object.keys(next.values).length ? rest : { ...rest, [id]: next }
}
</script>

<template>
  <section class="border-t" data-name="Skills" data-hire-skills>
    <Head title="Skills it gets" as="h3" :count="`${ticked} of ${skills.length}`" />
    <p v-if="!skills.length" class="border-t px-4 py-2.5 text-[13px] text-muted-foreground">There are no skills yet. You can write one later in <RouterLink to="/company/skills" class="open tap inline-flex items-center justify-center text-foreground max-md:min-w-11">Skills</RouterLink>.</p>
    <ul v-else class="divide-y divide-border/60 border-t"><UseRow v-for="s in skills" :key="s.id" tick :name="s.name" :sub="s.description" :use="uses[s.id] ?? NO_USE" :settings="s.settings" :label="s.name" @change="c => change(s.id, c)" /></ul>
  </section>
</template>
