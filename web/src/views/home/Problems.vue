<script setup lang="ts">
import type { HomeAnswer, HomeProblem } from '../../../../server/src/api-types.ts'
import { BrainCircuitIcon, CircleStopIcon, GaugeIcon, PauseIcon } from '@lucide/vue'
import { past } from '../../state/format'
import { problemWord } from './words'
import Card from './Card.vue'

defineProps<{ d: HomeAnswer }>()
const icons = { stopped: CircleStopIcon, model: BrainCircuitIcon, agent: PauseIcon, limit: GaugeIcon }
const to = (p: HomeProblem) => p.kind === 'stopped' ? `/projects/${p.project.id}/${p.id}` : p.kind === 'agent' ? `/company/${p.id}` : p.kind === 'model' ? '/settings/models' : '/settings/limits'
const title = (p: HomeProblem) => p.kind === 'stopped' ? p.title : p.kind === 'model' ? `${p.name} rests` : p.kind === 'agent' ? `${p.name} is paused` : 'The limit of the day is reached'
const key = (p: HomeProblem) => p.kind === 'limit' ? 'limit' : p.id
</script>

<template>
  <Card id="problems" title="Problems" note="In the last 7 days">
    <template #link><span class="text-muted-foreground text-xs" data-n="problems.total">{{ d.problems.total > d.problems.list.length ? `${d.problems.list.length} of ${d.problems.total}` : d.problems.total }}</span></template>
    <ul class="divide-y divide-border/65 border-t">
      <li v-for="p in d.problems.list" :key="key(p)" class="flex min-h-13 items-start gap-2.5 px-4 py-2 text-[13px]" :data-row="`problem.${key(p)}`">
        <component :is="icons[p.kind]" class="mt-0.5 size-4 shrink-0 text-bad max-md:mt-3.5" />
        <div class="flex-1"><RouterLink :to="to(p)" class="open tap flex items-center font-medium"><span class="truncate">{{ title(p) }}</span></RouterLink><p class="text-muted-foreground text-xs leading-5" :data-n="p.kind === 'model' ? `problem.${p.id}.until` : undefined">{{ problemWord(p, d.day) }}</p></div>
        <span v-if="p.kind === 'stopped' || p.kind === 'agent'" class="data shrink-0 text-muted-foreground max-md:mt-3" :data-n="`problem.${p.id}.at`">{{ past(p.at) }}</span>
      </li>
    </ul>
  </Card>
</template>
