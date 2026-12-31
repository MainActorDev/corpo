<script setup lang="ts">
import type { Skill } from '../skills'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { skillAt } from '../place'
import { needsOf, nowOf, problemOf } from '../skills'

/** What the owner must know about a skill before he trusts it. */
const props = defineProps<{ skill: Skill }>()
const problem = computed(() => problemOf(props.skill))
const needs = computed(() => needsOf(nowOf(props.skill).files))
</script>

<template>
  <section v-if="problem" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-problem><div class="min-w-56 flex-1"><h3 class="font-semibold text-sm">Its settings cannot be read</h3><p class="mt-0.5 text-[13px] text-muted-foreground">{{ problem }} Agents get the text, but no settings.</p></div><Button size="sm" as-child><RouterLink :to="`${skillAt(skill.name)}?edit=1`">Fix the file</RouterLink></Button></section>
  <section v-if="needs.length" class="border-b bg-ask/[0.06] px-4 py-3" data-needs><h3 class="font-semibold text-sm">Corpo cannot do this yet</h3><p class="mt-0.5 text-[13px] text-muted-foreground">It wants to run <template v-for="([program, path], i) in needs" :key="path">{{ i ? ', ' : '' }}<span class="data">{{ path }}</span> with {{ program }}</template>. Agents can read the file, but not run it. They are told so.</p></section>
</template>
