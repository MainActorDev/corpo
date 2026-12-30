<script setup lang="ts">
import type { AgentDetail } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { placeOf, runStatus, runWord } from '../../state/agents'
import { now } from '../../state/clock'
import { count, span, statusOf, when } from '../../state/format'
import Head from '../Head.vue'
import StatusLabel from '../StatusLabel.vue'

/** What the agent does now and what it did last. The steps are in the thread. */
const props = defineProps<{ agent: AgentDetail }>()
const work = computed(() => props.agent.now)
const used = computed(() => work.value ? work.value.usedMs + (work.value.runningSince === null ? 0 : Math.max(0, now.value - work.value.runningSince)) : 0)
const isCoordinator = computed(() => props.agent.builtin === 'coordinator')
</script>

<template>
  <section data-name="Current work">
    <div class="flex min-h-10 items-center gap-2 px-4 max-md:min-h-11">
      <h3 class="truncate font-medium text-[13px]">{{ work ? work.title : agent.paused ? 'Paused' : 'Free for work' }}</h3>
      <template v-if="work"><StatusLabel :status="statusOf[work.state]" /><Button size="sm" variant="ghost" class="-mr-2 ml-auto" as-child><RouterLink :to="placeOf(agent, work)">{{ isCoordinator ? 'Open the chat' : 'Open thread' }}</RouterLink></Button></template>
    </div>
    <p v-if="work" class="px-4 pb-3 text-[13px] text-muted-foreground">Time used <span class="data text-foreground" data-elapsed>{{ span(used) }}</span> of <span class="data text-foreground">{{ span(work.limitMs) }}</span></p>
    <p v-else class="px-4 pb-3 text-[13px] text-muted-foreground">{{ isCoordinator ? 'It reads what you write in a project chat, and decides who works.' : agent.paused ? 'It gets work again when you end the pause.' : 'Ask for it in a project chat. The Coordinator gives it the work.' }}</p>
  </section>

  <section class="border-t" data-name="Recent runs">
    <Head title="Recent runs" as="h3" :count="agent.runs.length" />
    <p v-if="!agent.runs.length" class="px-4 pb-3 text-[13px] text-muted-foreground">It has not worked yet.</p>
    <div v-else class="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" aria-label="Recent runs" tabindex="0">
      <table class="rows data min-w-[46rem]">
        <thead><tr><th>Task</th><th>State</th><th>Started</th><th class="num">Time</th><th class="num">Tokens in</th><th class="num">Out</th><th class="num">Calls</th><th class="num">Version</th></tr></thead>
        <tbody>
          <tr v-for="r in agent.runs" :key="r.runId" class="max-md:h-11" :data-run="r.runId">
            <td class="max-w-64 font-sans text-[13px]"><RouterLink :to="placeOf(agent, r)" class="open tap flex items-center"><span class="truncate" :title="r.title">{{ r.title }}</span></RouterLink></td>
            <td><StatusLabel :status="runStatus[r.state]" :word="runWord(r.state)" class="font-sans" /></td>
            <td class="text-muted-foreground">{{ when(r.startedAt) }}</td>
            <td class="num">{{ span(r.ms) }}</td><td class="num">{{ count(r.tokensIn) }}</td><td class="num">{{ count(r.tokensOut) }}</td><td class="num">{{ r.calls }}</td><td class="num" data-run-version>{{ r.version ?? '-' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
