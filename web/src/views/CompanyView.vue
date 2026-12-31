<script setup lang="ts">
import type { AgentsAnswer } from '../../../server/src/api-types.ts'
import { CornerDownRightIcon, UserPlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { hoursOf } from '../state/agents'
import { count } from '../state/format'
import { useAnswer } from '../state/live'
import AgentRow from '../parts/agent/AgentRow.vue'
import DayLanes from '../parts/agent/DayLanes.vue'
import CompanyBar from '../parts/CompanyBar.vue'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'

useTitle('Company - Corpo')
const route = useRoute()
const answer = useAnswer<AgentsAnswer>('/api/agents')
const a = computed(() => answer.data)
const joined = computed(() => a.value?.agents.find(x => x.id === route.query.joined))
const working = computed(() => a.value?.agents.filter(x => x.now?.state === 'working').length ?? 0)
/** The Coordinator hands work to everybody below it. Those without a department come first. */
const groups = computed(() => ['', ...a.value?.departments ?? []].map(name => ({ name, agents: a.value!.agents.filter(x => x.builtin !== 'coordinator' && x.department === name) })).filter(g => g.agents.length))
const facts = computed(() => {
  const s = a.value!.summary
  return [['Agents', String(s.agents)], ['Working', `${s.working} of ${s.atOnce} at once`], ['Time this week', hoursOf(s.weekMs)], ['Tokens this week', count(s.weekTokens)]]
})
const heading = ref<HTMLElement | null>(null)
// After a hire or a removal the button that was used is gone, and the focus with it.
watch(() => a.value && (joined.value?.id ?? true), async () => {
  await nextTick()
  if (document.activeElement === document.body)
    heading.value?.focus({ preventScroll: true })
}, { immediate: true })
</script>

<template>
  <main class="flex flex-col">
    <CompanyBar tab="agents"><Button size="sm" as-child><RouterLink to="/company/hire" aria-label="Hire an agent"><UserPlusIcon class="size-3.5" /><span>Hire<span class="max-md:hidden"> an agent</span></span></RouterLink></Button></CompanyBar>
    <Loading v-if="!a" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto" data-company>
      <header class="flex flex-wrap items-center gap-x-8 gap-y-3 border-b px-4 py-3" data-name="Heading">
        <div class="min-w-56 flex-1" :role="joined && 'status'" :data-joined="joined?.name">
          <h2 ref="heading" tabindex="-1" class="font-semibold text-lg leading-6 tracking-tight outline-none [overflow-wrap:anywhere]">{{ joined ? `${joined.name} joined` : `${working} of ${a.summary.agents} agents are working` }}</h2>
          <p v-if="joined" class="text-[13px] text-muted-foreground">It gets work when you ask for it in a project chat.</p>
          <p v-else-if="a.departments.length" class="text-[13px] text-muted-foreground">{{ a.departments.length }} {{ a.departments.length === 1 ? 'department' : 'departments' }}</p>
        </div>
        <Button v-if="joined" variant="outline" size="sm" as-child><RouterLink :to="`/company/${joined.id}`">Open its profile</RouterLink></Button>
        <dl class="flex divide-x max-md:grid max-md:w-full max-md:grid-cols-2 max-md:gap-y-2 max-md:divide-x-0" aria-label="This week"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 last:pr-0 max-md:px-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!" :data-fact="k">{{ v }}</dd></div></dl>
      </header>
      <section v-if="a.agents.every(x => !x.model)" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-model-off><div class="min-w-64 flex-1"><h3 class="font-semibold text-sm">No agent can work now</h3><p class="mt-0.5 text-[13px] text-muted-foreground">There is no AI model for them yet.</p></div><Button as-child><RouterLink to="/settings/models">Open AI models</RouterLink></Button></section>

      <section class="border-b" data-name="Departments">
        <table class="rows">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Now</th><th class="max-lg:hidden">Run</th><th class="max-xl:hidden">Model</th><th class="max-xl:hidden">Tools</th><th class="max-sm:hidden">Used today</th><th class="num max-xl:hidden">Runs</th><th class="num max-xl:hidden">Tokens</th></tr></thead>
          <tbody><AgentRow v-for="x in a.agents.filter(y => y.builtin === 'coordinator')" :key="x.id" :agent="x" /></tbody>
          <tbody v-for="g in groups" :key="g.name" class="border-t" :data-dept="g.name">
            <tr v-if="g.name" class="bg-inset"><th colspan="8" scope="rowgroup" class="h-7"><span class="flex items-center gap-2"><CornerDownRightIcon class="mx-1.5 size-3" />{{ g.name }}</span></th></tr>
            <AgentRow v-for="x in g.agents" :key="x.id" :agent="x" :inside="!!g.name" />
          </tbody>
        </table>
      </section>

      <section data-name="Today">
        <Head title="Runs today" :note="a.runsToday.length ? 'Blue is running, amber asked you' : undefined" />
        <DayLanes v-if="a.runsToday.length" :answer="a" />
        <p v-else class="px-4 pb-4 text-[13px] text-muted-foreground" data-no-runs>No agent has worked today.</p>
      </section>
    </div>
  </main>
</template>
