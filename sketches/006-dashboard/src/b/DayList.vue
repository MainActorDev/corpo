<script setup lang="ts">
import type { DashboardAnswer } from '../missing'
import RoleMark from '@web/parts/RoleMark.vue'
import { computed } from 'vue'
import Card from '../parts/Card.vue'
import More from '../parts/More.vue'
import { clockOf } from '../words'
import { kinds, lanesOf } from './day'

/** The day on a phone: what starts later, and below it what ran, the newest first. What runs now stands in the card above. */
const props = defineProps<{ d: DashboardAnswer }>()
const MOST = 6
const all = computed(() => lanesOf(props.d).flatMap(l => l.items))
const later = computed(() => all.value.filter(i => i.kind === 'planned').sort((a, b) => a.start - b.start))
const ran = computed(() => all.value.filter(i => i.kind !== 'planned' && i.kind !== 'working' && i.kind !== 'turn').sort((a, b) => b.start - a.start))
const groups = computed(() => [{ id: 'later', title: 'Starts later today', list: later.value }, { id: 'ran', title: 'Ran today', list: ran.value }].filter(g => g.list.length))
</script>

<template>
  <Card v-if="groups.length" id="day" title="Today">
    <template #link><More to="/company">All agents</More></template>
    <template v-for="g in groups" :key="g.id">
      <h3 class="flex items-center border-y bg-inset px-4 py-1 text-muted-foreground text-xs"><span class="flex-1">{{ g.title }}</span><span class="tabular-nums" :data-n="`list.${g.id}`">{{ g.list.length > MOST ? `${MOST} of ${g.list.length}` : g.list.length }}</span></h3>
      <ul class="divide-y divide-border/65">
        <li v-for="i in g.list.slice(0, MOST)" :key="i.key" class="flex items-start gap-3 px-4 py-2 text-[13px]" :data-item="i.key"><span class="data mt-3 w-9 shrink-0" :data-n="`item.${i.key}.start`">{{ clockOf(i.start) }}</span><div class="flex-1"><RouterLink :to="i.to" class="open tap flex items-center font-medium"><span class="name">{{ i.title }}</span></RouterLink><p class="flex items-center gap-1.5 text-muted-foreground text-xs leading-5"><RoleMark :name="i.agent" class="size-4" /><span class="truncate">{{ i.agent }}</span></p></div><div class="mt-3 shrink-0 text-right text-xs leading-5"><p class="flex items-center justify-end gap-1.5"><span :class="['h-2.5 w-3.5 rounded-[2px]', kinds[i.kind].look]" />{{ kinds[i.kind].word }}</p><p v-if="i.cost" class="data text-muted-foreground" :data-n="`item.${i.key}.cost`">{{ i.cost }}</p></div></li>
      </ul>
    </template>
  </Card>
</template>
