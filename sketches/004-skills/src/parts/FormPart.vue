<script setup lang="ts">
import type { Skill } from '../skills'
import Head from '@web/parts/Head.vue'
import { computed } from 'vue'
import { nowOf, problemOf } from '../skills'

/** The settings that a skill brings, and what an agent gets until it has its own. */
const props = defineProps<{ skill: Skill }>()
const form = computed(() => nowOf(props.skill).form)
const word = (value: string, kind: string) => kind === 'yesno' ? value === 'yes' ? 'Yes' : 'No' : value || 'Empty'
</script>

<template>
  <section class="pb-2" data-name="Settings">
    <Head title="Settings" as="h3" :count="form.length" />
    <p v-if="!form.length" class="px-4 pb-1 text-[13px] text-muted-foreground">{{ problemOf(skill) ? 'None, until corpo.json can be read.' : 'It has none. It is the same for every agent.' }}</p>
    <template v-else>
      <dl><div v-for="f in form" :key="f.id" class="flex min-h-7 items-center gap-3 px-4 text-[13px] max-md:min-h-9"><dt class="flex-1 text-muted-foreground">{{ f.label }}</dt><dd class="max-w-[50%] text-right [overflow-wrap:anywhere]">{{ word(f.value, f.kind) }}</dd></div></dl>
      <p class="px-4 pt-1 text-muted-foreground text-xs">Each agent starts with these. You can change them for each agent below.</p>
    </template>
  </section>
</template>
