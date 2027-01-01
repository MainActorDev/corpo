<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import { ahead } from '../../state/format'
import { scheduleAt } from '../../state/schedules'
import Card from './Card.vue'

defineProps<{ d: HomeAnswer }>()
</script>

<template>
  <Card id="coming" title="Coming up" note="The next start of each schedule">
    <template #link><span v-if="d.coming.total > d.coming.list.length" class="text-muted-foreground text-xs">next <span data-n="coming.shown">{{ d.coming.list.length }}</span> of <span data-n="coming.total">{{ d.coming.total }}</span></span></template>
    <ul class="divide-y divide-border/65 border-t">
      <li v-for="s in d.coming.list" :key="s.id" class="flex min-h-13 items-center gap-3 px-4 py-1.5 text-[13px]" :data-row="`coming.${s.id}`">
        <div class="flex-1"><RouterLink :to="scheduleAt(s.project.id, s.id)" class="open tap flex items-center font-medium"><span class="truncate">{{ s.title }}</span></RouterLink><p class="truncate text-muted-foreground text-xs">{{ s.agent?.name ?? 'Its agent was removed' }}, {{ s.project.name }}</p></div>
        <span class="data shrink-0" :data-n="`coming.${s.id}.at`">{{ ahead(s.at) }}</span>
      </li>
    </ul>
  </Card>
</template>
