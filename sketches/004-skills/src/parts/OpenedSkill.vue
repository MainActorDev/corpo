<script setup lang="ts">
import type { Step } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { skillAt } from '../place'
import { byId, nowOf } from '../skills'

/** Under the text that the agent read: the way to the skill, and whether it is newer now. */
const props = defineProps<{ step: Step }>()
const skill = computed(() => byId((JSON.parse(props.step.detail.arguments ?? '{}') as { name?: string }).name ?? ''))
const read = computed(() => Number(/version (\d+)$/.exec(props.step.title ?? '')?.[1]))
</script>

<template>
  <p v-if="skill" class="flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground" data-opened-skill><RouterLink :to="skillAt(skill.name)" class="open tap inline-flex items-center text-foreground">Open {{ skill.name }}</RouterLink><span v-if="nowOf(skill).nr > read">Version {{ nowOf(skill).nr }} is the newest. This task keeps the one it started with.</span></p>
  <p v-else class="text-[13px] text-muted-foreground">This skill was removed.</p>
</template>
