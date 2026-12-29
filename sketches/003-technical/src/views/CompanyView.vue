<script setup lang="ts">
import type { AgentId } from '../state'
import { CornerDownRightIcon, UserPlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DayLanes from '../parts/DayLanes.vue'
import Head from '../parts/Head.vue'
import RoleMark from '../parts/RoleMark.vue'
import RunId from '../parts/run/RunId.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import ToolCounts from '../parts/ToolCounts.vue'
import BackBar from '../shell/BackBar.vue'
import { agentNow, agents, company, count, depts, elapsedOf, hm, model, settings, span, stats, team, threadList, threadRuns, threads, today, toolGroups, usage } from '../state'

const route = useRoute()
const router = useRouter()
const joined = computed(() => agents[String(route.query.joined ?? '')])
const groups = computed(() => depts.map(d => ({ name: d, agents: team.filter(a => agents[a]!.dept === d) })).filter(g => g.agents.length))
const busy = computed(() => team.filter(a => agentNow(a).status === 'working').length)
function run(a: AgentId) {
  const id = agentNow(a).thread
  return id && threads[id].status !== 'waiting' ? threads[id] : undefined
}
const next = (a: AgentId) => threadList.value.find(t => t.agent === a && t.status === 'waiting')
/** Minutes used today, against the day limit the owner set. */
const used = (a: AgentId) => usage.value.days[today]![a] ?? 0
const tokens = (a: AgentId) => threadRuns(a).reduce((n, r) => n + r.input + r.output, 0)
const facts = computed(() => [['Agents', String(team.length)], ['Working', `${busy.value} of ${settings.atOnce} at once`], ['Time this week', hm(stats.value.seconds)], ['Tokens this week', count(team.reduce((n, a) => n + tokens(a), 0))]])
</script>

<template>
  <main class="flex flex-col" data-name="Company">
    <BackBar title="Company"><Button size="sm" aria-label="Hire an agent" v-to="'/company/hire'"><UserPlusIcon class="size-3.5" /><span>Hire<span class="max-md:hidden"> an agent</span></span></Button></BackBar>
    <div class="flex-1 overflow-y-auto">
      <header class="flex flex-wrap items-center gap-x-8 gap-y-3 border-b px-4 py-3" data-name="Heading">
        <div v-if="joined" role="status" class="min-w-56 flex-1"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ joined.name }} joined {{ joined.dept }}</h2><p class="text-[13px] text-muted-foreground">It starts when you give it a task.</p></div>
        <div v-else class="min-w-56 flex-1"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ busy }} of {{ team.length }} agents are working</h2><p class="text-[13px] text-muted-foreground">{{ company }}, {{ groups.length }} departments</p></div>
        <Button v-if="joined" variant="outline" size="sm" v-to="`/company/${route.query.joined}`">Open its profile</Button>
        <dl class="flex divide-x max-md:grid max-md:w-full max-md:grid-cols-2 max-md:gap-y-2 max-md:divide-x-0" aria-label="This week"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 last:pr-0 max-md:px-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!">{{ v }}</dd></div></dl>
      </header>

      <section class="border-b" data-name="Departments">
        <table class="rows">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Now</th><th class="max-lg:hidden">Run</th><th class="max-xl:hidden">Model</th><th class="max-xl:hidden">Tools</th><th class="max-sm:hidden">Used today</th><th class="num max-xl:hidden">Runs</th><th class="num max-xl:hidden">Tokens</th></tr></thead>
          <!-- The Coordinator hands work to every department below it. -->
          <tbody><tr class="h-11"><td><span class="flex items-center gap-2.5"><RoleMark agent="coordinator" class="size-6" /><span class="font-medium">{{ agents.coordinator!.name }}</span></span></td><td colspan="7" class="text-muted-foreground max-md:hidden">{{ agents.coordinator!.line }}</td></tr></tbody>
          <tbody v-for="g in groups" :key="g.name" :data-dept="g.name" :data-name="g.name" class="border-t">
            <tr class="bg-inset"><td colspan="8" class="h-7! text-muted-foreground text-xs"><span class="flex items-center gap-2"><CornerDownRightIcon class="mx-1.5 size-3" />{{ g.name }}</span></td></tr>
            <tr v-for="a in g.agents" :key="a" :data-agent-tile="a" class="h-14 cursor-pointer" @click="router.push(`/company/${a}`)">
              <td><span class="flex items-center gap-2.5 md:pl-6"><RoleMark :agent="a" class="size-7" /><span><RouterLink :to="`/company/${a}`" class="open font-medium" @click.stop>{{ agents[a]!.name }}</RouterLink><span class="block max-w-80 truncate text-muted-foreground text-xs max-xl:max-w-56 max-md:hidden">{{ agents[a]!.line }}</span><StatusLabel :status="agentNow(a).status" class="flex md:hidden" /></span></span></td>
              <td class="w-full max-w-0 max-md:hidden"><p class="truncate">{{ run(a)?.title ?? (next(a) ? `Next: ${next(a)!.title.toLowerCase()}` : 'Free for work') }}</p><p class="flex items-center gap-3"><StatusLabel :status="agentNow(a).status" /><span v-if="run(a) && next(a)" class="truncate border-l pl-3 text-muted-foreground text-xs">Next: {{ next(a)!.title.toLowerCase() }}</span></p></td>
              <td class="max-lg:hidden"><template v-if="run(a)"><RunId :thread="run(a)!.id" /><p class="data text-muted-foreground">{{ span(elapsedOf(run(a)!.id)) }} of {{ span(run(a)!.limit * 60) }}</p></template><span v-else class="data text-muted-foreground">no run</span></td>
              <td class="data max-xl:hidden">{{ model.id }}</td>
              <td class="max-xl:hidden"><ToolCounts short :groups="toolGroups(a)" /></td>
              <td class="max-sm:hidden"><p class="data">{{ Math.round(used(a)) }} of {{ agents[a]!.perDay }} min</p><p class="mt-1 h-1 w-28 bg-foreground/15"><span class="block h-full bg-foreground/60" :style="{ width: `${Math.min(100, used(a) / agents[a]!.perDay * 100)}%` }" /></p></td>
              <td class="num data max-xl:hidden">{{ threadRuns(a).length }}</td><td class="num data max-xl:hidden">{{ count(tokens(a)) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section data-name="Today"><Head title="Runs today" note="Blue is running, amber waits for you" /><DayLanes /></section>
    </div>
  </main>
</template>
