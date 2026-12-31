<script setup lang="ts">
import type { Skill } from '../skills'
import { AlertCircleIcon } from '@lucide/vue'
import FindSkill from '../parts/FindSkill.vue'
import { skillAt } from '../place'
import { problemOf, usedBy, useFind } from '../skills'

/** The list on the left. It keeps its place and its filter while the skills change beside it. */
defineProps<{ current?: string }>()
const { text, found } = useFind()
const line = (s: Skill) => { const n = usedBy(s).length; return n ? `${n} ${n === 1 ? 'agent' : 'agents'}` : 'No agent' }
</script>

<template>
  <nav class="overflow-y-auto bg-inset px-2 pt-2 pb-6 max-md:bg-transparent" aria-label="Skills" data-skill-list>
    <FindSkill v-model="text" class="mb-2" />
    <ul>
      <li v-for="s in found" :key="s.id"><RouterLink :to="skillAt(s.name)" :aria-current="current === s.id || undefined" :data-skill="s.name" :class="['flex min-h-11 items-center gap-2 rounded-sm px-2 py-1 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', current === s.id ? 'bg-foreground/10' : 'hover:bg-foreground/5']"><span class="flex-1"><span :class="['block truncate text-[13px]', current === s.id && 'font-medium']">{{ s.name }}</span><span class="block truncate text-muted-foreground text-xs">{{ line(s) }}</span></span><span v-if="problemOf(s)" class="flex shrink-0 items-center gap-1 text-xs" data-has-problem><AlertCircleIcon class="size-3.5 text-ask" />Problem</span></RouterLink></li>
    </ul>
    <p v-if="!found.length" class="px-2 text-[13px] text-muted-foreground" role="status">No skill has "{{ text }}" in its name or description.</p>
  </nav>
</template>
