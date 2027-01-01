<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import { useRouter } from 'vue-router'
import { past } from '../../state/format'
import { costWord } from './words'
import Card from './Card.vue'
import More from './More.vue'

defineProps<{ d: HomeAnswer }>()
const router = useRouter()
const zero = (n: number) => n ? '' : 'text-muted-foreground'
</script>

<template>
  <Card id="projects" title="Projects" note="Totals of 30 days">
    <template #link><More to="/projects">{{ d.projects.total > d.projects.list.length ? 'All' : 'Open' }} <span v-if="d.projects.total > d.projects.list.length" class="mx-1" data-n="projects.total">{{ d.projects.total }}</span> projects</More></template>
    <table class="rows">
      <thead><tr><th>Project</th><th class="num @max-lg:hidden">Working</th><th class="num @max-lg:hidden">Waits for you</th><th class="num">Finished</th><th class="num">Spent</th><th class="num @max-xl:hidden">Last activity</th></tr></thead>
      <tbody>
        <tr v-for="p in d.projects.list" :key="p.id" class="h-13 cursor-pointer" :data-row="`project.${p.id}`" @click="router.push(`/projects/${p.id}`)">
          <td class="w-full max-w-0"><RouterLink :to="`/projects/${p.id}`" class="open tap flex items-center font-medium" @click.stop><span class="name">{{ p.name }}</span></RouterLink><span class="block truncate text-muted-foreground text-xs @lg:hidden"><span v-if="p.working" class="mr-2"><span :data-n="`project.${p.id}.working`">{{ p.working }}</span> working</span><span v-if="p.waitsForYou" class="mr-2 text-ask"><span :data-n="`project.${p.id}.waits`">{{ p.waitsForYou }}</span> {{ p.waitsForYou === 1 ? 'waits' : 'wait' }} for you</span></span><span class="block truncate text-muted-foreground text-xs @xl:hidden" :data-n="`project.${p.id}.last`">{{ p.lastAt ? past(p.lastAt) : 'no work yet' }}</span></td>
          <td :class="['num data @max-lg:hidden', zero(p.working)]" :data-n="`project.${p.id}.working`">{{ p.working }}</td>
          <td :class="['num data @max-lg:hidden', p.waitsForYou ? 'font-medium text-ask' : zero(0)]" :data-n="`project.${p.id}.waits`">{{ p.waitsForYou }}</td>
          <td :class="['num data', zero(p.finished)]" :data-n="`project.${p.id}.finished`">{{ p.finished }}</td>
          <td class="cost num data" :data-n="`project.${p.id}.spent`">{{ costWord(p.cost) }}</td>
          <td class="num data text-muted-foreground @max-xl:hidden" :data-n="`project.${p.id}.last`">{{ p.lastAt ? past(p.lastAt) : 'no work yet' }}</td>
        </tr>
      </tbody>
    </table>
  </Card>
</template>
