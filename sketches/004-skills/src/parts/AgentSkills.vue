<script setup lang="ts">
import type { AgentDetail } from '../../../../server/src/api-types.ts'
import type { Use } from '../skills'
import { ChevronDownIcon } from '@lucide/vue'
import Head from '@web/parts/Head.vue'
import { grouped } from '@web/state/format'
import { computed, reactive, ref } from 'vue'
import { skillAt, skillsAt } from '../place'
import { alwaysOf, MAX, nowOf, setUse, skills, useOf } from '../skills'
import UseRow from './UseRow.vue'

/** The skills of one agent, on its profile. First those it has. The others are one click away. */
const props = defineProps<{ agent: AgentDetail }>()
const id = computed(() => props.agent.id)
const has = computed(() => skills.filter(s => useOf(s, id.value).on))
const all = ref(false)
/** A skill that is switched off here stays where it is until the page is opened again. */
const seen = reactive(new Set(has.value.map(s => s.id)))
const mine = computed(() => skills.filter(s => seen.has(s.id)))
const others = computed(() => skills.filter(s => !seen.has(s.id)))
const always = computed(() => alwaysOf(id.value))
const problems = reactive<Record<string, string>>({})
const change = (skill: string, c: Partial<Use>) => { problems[skill] = setUse(skills.find(s => s.id === skill)!, id.value, c) }
</script>

<template>
  <section class="pb-2" data-name="Skills" data-agent-skills>
    <Head title="Skills" as="h3" :count="agent.builtin === 'coordinator' ? undefined : has.length" />
    <p v-if="agent.builtin === 'coordinator'" class="px-4 pb-1 text-[13px] text-muted-foreground">The {{ agent.name }} works without skills.</p>
    <p v-else-if="!skills.length" class="px-4 pb-1 text-[13px] text-muted-foreground">There are no skills yet. <RouterLink :to="skillsAt()" class="open tap inline-flex items-center text-foreground">Open Skills</RouterLink></p>
    <template v-else>
      <ul class="divide-y divide-border/60 border-y">
        <UseRow v-for="s in [...mine, ...all ? others : []]" :key="s.id" :name="s.name" :to="skillAt(s.name)" :sub="nowOf(s).description" :use="useOf(s, id)" :form="nowOf(s).form" :label="`Let the ${agent.name} use ${s.name}`" :problem="problems[s.id]" @change="c => change(s.id, c)" />
        <li v-if="others.length"><button type="button" :aria-expanded="all" class="flex min-h-10 w-full items-center gap-2 px-4 text-left text-[13px] text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.035] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11" data-others @click="all = !all"><ChevronDownIcon :class="['size-3.5', !all && '-rotate-90']" />{{ others.length }} {{ mine.length ? 'more' : 'to choose from' }}</button></li>
      </ul>
      <p v-if="always" class="px-4 pt-2 text-muted-foreground text-xs">Always used: <span class="data">{{ grouped(always) }}</span> of <span class="data">{{ grouped(MAX.always) }}</span> characters</p>
      <p class="px-4 pt-1 text-muted-foreground text-xs">Changes count for tasks that start after them.</p>
    </template>
  </section>
</template>
