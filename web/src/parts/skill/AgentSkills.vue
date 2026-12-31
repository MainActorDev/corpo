<script setup lang="ts">
import type { AgentAnswer } from '../../../../server/src/api-types.ts'
import { ChevronDownIcon } from '@lucide/vue'
import { computed, reactive, ref } from 'vue'
import { grouped } from '../../state/format'
import Head from '../Head.vue'
import SavedUse from './SavedUse.vue'

/** The skills of one agent, on its profile. First those it has. The others are one click away. */
const props = defineProps<{ answer: AgentAnswer }>()
const a = computed(() => props.answer.agent)
const on = computed(() => a.value.skills.filter(s => s.on))
const all = ref(false)
/** A skill that is switched off here stays where it is until the page is opened again. */
const seen = reactive(new Set(on.value.map(s => s.id)))
const mine = computed(() => a.value.skills.filter(s => seen.has(s.id)))
const others = computed(() => a.value.skills.filter(s => !seen.has(s.id)))
</script>

<template>
  <section class="pb-2" data-name="Skills" data-agent-skills>
    <Head title="Skills" as="h3" :count="a.can.skills ? on.length : undefined" />
    <p v-if="!a.can.skills" class="px-4 pb-1 text-[13px] text-muted-foreground">The {{ a.name }} works without skills.</p>
    <p v-else-if="!a.skills.length" class="px-4 pb-1 text-[13px] text-muted-foreground">There are no skills yet. <RouterLink to="/company/skills" class="open tap inline-flex items-center text-foreground">Open Skills</RouterLink></p>
    <template v-else>
      <ul class="divide-y divide-border/60 border-y">
        <SavedUse v-for="s in [...mine, ...all ? others : []]" :key="s.id" :skill-id="s.id" :agent-id="a.id" :answer="answer" :use="s" :name="s.name" :to="`/company/skills/${s.id}`" :sub="s.description" :settings="s.settings" :label="`Let the ${a.name} use ${s.name}`" />
        <li v-if="others.length"><button type="button" :aria-expanded="all" class="flex min-h-10 w-full items-center gap-2 px-4 text-left text-[13px] text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.035] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11" data-others @click="all = !all"><ChevronDownIcon :class="['size-3.5', !all && '-rotate-90']" />Add a skill, {{ others.length }} to choose from</button></li>
      </ul>
      <p v-if="a.always.used" class="px-4 pt-2 text-muted-foreground text-xs" data-always>Always used: <span class="data">{{ grouped(a.always.used) }}</span> of <span class="data">{{ grouped(a.always.max) }}</span> characters</p>
      <p class="px-4 pt-1 text-muted-foreground text-xs">When it fits: the agent reads the description and opens the skill itself. Always: the whole text is in its instructions. Changes count for tasks that start after them.</p>
    </template>
  </section>
</template>
