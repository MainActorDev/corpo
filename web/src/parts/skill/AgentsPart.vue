<script setup lang="ts">
import type { SkillAnswer } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { valueOf } from '../../state/skills'
import Head from '../Head.vue'
import RoleMark from '../RoleMark.vue'

/** Who uses this skill. It is given and taken on the page of the agent, so that one place shows all that an agent has. */
const props = defineProps<{ answer: SkillAnswer }>()
const s = computed(() => props.answer.skill)
const using = computed(() => s.value.agents.filter(a => a.on).map((a) => {
  const own = s.value.settings.filter(x => valueOf(a, x) !== x.value).length
  return { id: a.id, name: a.name, how: `${a.use === 'always' ? 'Always' : 'When it fits'}${own ? `, ${own} ${own === 1 ? 'setting' : 'settings'} changed` : ''}` }
}))
</script>

<template>
  <section data-name="Agents">
    <Head title="Agents that use it" as="h3" :count="using.length" />
    <ul v-if="using.length" class="divide-y divide-border/60 border-y">
      <li v-for="a in using" :key="a.id" :data-use="a.name"><RouterLink :to="`/company/${a.id}`" class="flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><RoleMark :name="a.name" /><span class="min-w-0 flex-1 truncate">{{ a.name }}</span><span class="shrink-0 text-muted-foreground text-xs">{{ a.how }}</span></RouterLink></li>
    </ul>
    <p v-else class="px-4 text-[13px] text-muted-foreground" data-unused>No agent uses it yet.</p>
    <p class="px-4 py-2.5 text-muted-foreground text-xs">You give a skill to an agent on the page of the agent. <RouterLink to="/company" class="open tap inline-flex items-center text-foreground">Choose an agent</RouterLink></p>
  </section>
</template>
