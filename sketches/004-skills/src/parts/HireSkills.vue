<script setup lang="ts">
import type { Use } from '../skills'
import Head from '@web/parts/Head.vue'
import { computed } from 'vue'
import { skillsAt } from '../place'
import { hireSkills, nowOf, skills } from '../skills'
import UseRow from './UseRow.vue'

/** What the new agent can use from its first task on. */
const none: Use = { on: false, when: 'fits', values: {} }
const ticked = computed(() => skills.filter(s => hireSkills[s.id]?.on).length)
const change = (id: string, c: Partial<Use>) => { hireSkills[id] = { ...none, ...hireSkills[id], ...c } }
</script>

<template>
  <section class="border-t" data-name="Skills" data-hire-skills>
    <Head title="Skills it gets" as="h3" :count="`${ticked} of ${skills.length}`" />
    <p v-if="!skills.length" class="border-t px-4 py-2.5 text-[13px] text-muted-foreground">There are no skills yet. You can write one later in <RouterLink :to="skillsAt()" class="open tap inline-flex items-center text-foreground">Skills</RouterLink>.</p>
    <ul v-else class="divide-y divide-border/60 border-t"><UseRow v-for="s in skills" :key="s.id" tick :name="s.name" :sub="nowOf(s).description" :use="hireSkills[s.id] ?? none" :form="nowOf(s).form" :label="s.name" @change="c => change(s.id, c)" /></ul>
  </section>
</template>
