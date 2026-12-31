<script setup lang="ts">
import type { Step } from '../../../../server/src/api-types.ts'

/** Under the text that the agent read: the way to the skill, and whether it is newer now. */
defineProps<{ skill: NonNullable<Step['skill']> }>()
</script>

<template>
  <p v-if="skill.versionNow !== null" class="flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground" data-opened-skill><RouterLink :to="`/company/skills/${skill.id}`" class="open tap inline-flex items-center text-foreground [overflow-wrap:anywhere]">Open {{ skill.name }}</RouterLink><span v-if="skill.versionNow > skill.version">There is version {{ skill.versionNow }} now. This task keeps the one it started with.</span></p>
  <p v-else class="text-[13px] text-muted-foreground" data-opened-skill>This skill was removed.</p>
</template>
