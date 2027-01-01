<script setup lang="ts">
import type { DashAgent, DashboardAnswer } from '../missing'
import RoleMark from '@web/parts/RoleMark.vue'
import StatusLabel from '@web/parts/StatusLabel.vue'
import { statusOf } from '@web/state/format'
import { useRouter } from 'vue-router'
import { costWord } from '../words'
import Card from './Card.vue'
import More from './More.vue'

defineProps<{ d: DashboardAnswer }>()
const router = useRouter()
const isLead = (a: DashAgent) => a.builtin === 'coordinator'
</script>

<template>
  <Card id="agents" title="Agents" note="Totals of 30 days">
    <template #link><More to="/company">{{ d.agents.total > d.agents.list.length ? 'All' : 'Open' }} <span v-if="d.agents.total > d.agents.list.length" class="mx-1" data-n="agents.total">{{ d.agents.total }}</span> agents</More></template>
    <table class="rows">
      <thead><tr><th>Agent</th><th class="@max-lg:hidden">Now</th><th class="num">Finished</th><th class="num @max-md:hidden">Stopped</th><th class="num">Spent</th></tr></thead>
      <tbody>
        <tr v-for="a in d.agents.list" :key="a.id" class="h-13 cursor-pointer" :data-row="`agent.${a.id}`" @click="router.push(`/company/${a.id}`)">
          <td class="w-full max-w-0 @lg:w-2/5"><span class="flex items-center gap-2.5"><RoleMark :name="a.name" class="size-6" /><span class="flex-1"><RouterLink :to="`/company/${a.id}`" class="open tap flex items-center font-medium" @click.stop><span class="name">{{ a.name }}</span></RouterLink><StatusLabel v-if="a.now" :status="statusOf[a.now.state]" class="flex @lg:hidden" /><span v-else class="block truncate text-muted-foreground text-xs @lg:hidden">{{ a.pausedAt ? 'Paused' : isLead(a) ? 'Gives out the work' : 'Free for work' }}</span></span></span></td>
          <td class="w-3/5 max-w-0 @max-lg:hidden">
            <template v-if="a.now"><RouterLink :to="`/projects/${a.now.projectId}/${a.now.threadId}`" class="open line-clamp-2 whitespace-normal leading-4.5 [overflow-wrap:anywhere]" @click.stop>{{ a.now.title }}</RouterLink><span class="flex items-center gap-2"><StatusLabel :status="statusOf[a.now.state]" /><span v-if="a.open > 1" class="truncate text-muted-foreground text-xs">and <span :data-n="`agent.${a.id}.more`">{{ a.open - 1 }}</span> more open</span></span></template>
            <span v-else class="block truncate text-muted-foreground">{{ a.pausedAt ? 'Paused' : isLead(a) ? 'Gives out the work' : 'Free for work' }}</span>
          </td>
          <!-- The Coordinator gives out tasks and has none of its own. -->
          <td class="num data" :data-n="`agent.${a.id}.finished`">{{ isLead(a) ? '' : a.finished }}</td>
          <td :class="['num data @max-md:hidden', !a.stopped && 'text-muted-foreground']" :data-n="`agent.${a.id}.stopped`">{{ isLead(a) ? '' : a.stopped }}</td>
          <td class="cost num data" :data-n="`agent.${a.id}.spent`">{{ costWord(a.cost) }}</td>
        </tr>
      </tbody>
    </table>
  </Card>
</template>
