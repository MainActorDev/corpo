<script setup lang="ts">
import type { SkillDetail } from '../../../../server/src/api-types.ts'
import Head from '../Head.vue'

/** The settings that a skill brings, and what an agent gets until it has its own. */
defineProps<{ skill: SkillDetail }>()
const word = (value: string, kind: string) => kind === 'yes or no' ? value === 'yes' ? 'Yes' : 'No' : value || 'Empty'
</script>

<template>
  <section class="pb-2" data-name="Settings">
    <Head title="Settings" as="h3" :count="skill.settings.length" />
    <p v-if="!skill.settings.length" class="px-4 pb-1 text-[13px] text-muted-foreground">{{ skill.problem ? 'None, until corpo.json can be read.' : 'It has none. It is the same for every agent.' }}</p>
    <template v-else>
      <dl><div v-for="s in skill.settings" :key="s.id" class="flex min-h-7 items-center gap-3 px-4 text-[13px] max-md:min-h-9"><dt class="flex-1 text-muted-foreground [overflow-wrap:anywhere]">{{ s.label }}</dt><dd class="max-w-[50%] text-right [overflow-wrap:anywhere]">{{ word(s.value, s.kind) }}</dd></div></dl>
      <p class="px-4 pt-1 text-muted-foreground text-xs">Each agent starts with these. You can change them on the page of the agent.</p>
    </template>
  </section>
</template>
