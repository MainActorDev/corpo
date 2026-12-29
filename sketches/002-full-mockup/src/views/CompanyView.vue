<script setup lang="ts">
import type { AgentId, Status } from '../state'
import { UserPlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AgentDesk from '../parts/AgentDesk.vue'
import AgentPortrait from '../parts/AgentPortrait.vue'
import { colourOf } from '../parts/looks'
import PortraitTile from '../parts/PortraitTile.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import BackBar from '../shell/BackBar.vue'
import { phone } from '../size'
import { agentNow, agents, company, depts, team, threadList } from '../state'

const route = useRoute()
const joined = computed(() => agents[String(route.query.joined ?? '')])
const groups = computed(() => depts.map(d => ({ name: d, agents: team.filter(a => agents[a]!.dept === d) })))
const busy = computed(() => team.filter(a => agentNow(a).status === 'working').length)
/** Who works stands tall. Who is free sits back. */
const tall: Partial<Record<Status | 'free', string>> = { working: 'h-full', needs: 'h-[84%]', stopped: 'h-[84%]' }
const height = (a: AgentId) => tall[agentNow(a).status] ?? 'h-[66%]'
const next = (a: AgentId) => threadList.value.find(t => t.agent === a && t.status === 'waiting' && t.id !== agentNow(a).thread)
const word = (a: AgentId) => ({ working: agentNow(a).text, needs: 'Waits for your pick', stopped: 'Stopped at its limit' } as Record<string, string>)[agentNow(a).status]
</script>

<template>
  <main class="flex flex-col" data-name="Company">
    <BackBar title="Company"><Button size="sm" aria-label="Hire an agent" v-to="'/company/hire'"><UserPlusIcon /><span>Hire<span class="max-md:hidden"> an agent</span></span></Button></BackBar>
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[84rem] px-4 pt-7 pb-16 md:px-8">
        <div class="flex flex-wrap items-end justify-between gap-x-8 gap-y-3" data-name="Heading">
          <div v-if="joined" role="status"><h2 class="font-semibold text-3xl tracking-tight">{{ joined.name }} joined {{ joined.dept }}</h2><p class="mt-1.5 text-muted-foreground">It starts when you give it a task.</p></div>
          <div v-else><h2 class="font-semibold text-3xl tracking-tight">{{ busy }} of {{ team.length }} agents are working</h2><p class="mt-1.5 text-muted-foreground">{{ company }}, five departments</p></div>
          <Button v-if="joined" variant="outline" v-to="`/company/${route.query.joined}`">Open its profile</Button>
        </div>

        <!-- Computer and tablet: the team standing side by side -->
        <div v-if="!phone" class="mt-8 flex gap-3 lg:gap-4" data-name="Departments">
          <section v-for="g in groups" :key="g.name" class="flex flex-col" :style="{ flex: `${Math.max(1, g.agents.length * 0.8)} 1 0` }" :data-dept="g.name" :data-name="g.name">
            <div class="flex h-64 items-end gap-1.5 border-b-2 border-foreground lg:h-76">
              <button v-for="a in g.agents" :key="a" type="button" v-to="`/company/${a}`" :data-agent-tile="a" :aria-label="`${agents[a]!.name}, ${agentNow(a).text}`" :class="['group/tile relative flex flex-1 items-start justify-start overflow-hidden rounded-t-xl text-left outline-none transition-[height] duration-500 focus-visible:ring-[3px] focus-visible:ring-ring', height(a)]" :style="{ background: colourOf(a) }">
                <span class="relative z-10 block p-3 font-semibold text-[#1c1714] text-sm leading-tight lg:p-4 lg:text-base">{{ agents[a]!.name }}</span>
                <AgentPortrait :agent="a" bust class="-translate-x-1/2 absolute bottom-0 left-1/2 h-[80%] w-auto max-w-none transition-transform duration-300 group-hover/tile:translate-y-[-3px]" />
              </button>
            </div>
            <h3 class="mt-4 font-semibold text-lg tracking-tight">{{ g.name }}</h3>
            <div v-for="a in g.agents" :key="a" class="mt-1 mb-4 flex flex-1 flex-col">
              <p v-if="g.agents.length > 1" class="mt-1 font-medium text-sm">{{ agents[a]!.name }}</p>
              <StatusLabel wrap :status="agentNow(a).status" :word="word(a)" class="md:max-lg:min-h-9 md:max-lg:items-start" />
              <div class="mt-3"><AgentDesk :agent="a" /></div>
              <p v-if="next(a) || agentNow(a).status === 'waiting'" class="mt-2.5 text-muted-foreground text-xs leading-relaxed">{{ next(a) ? `Next: ${next(a)!.title.toLowerCase()}` : agentNow(a).text }}</p>
            </div>
          </section>
        </div>

        <!-- Phone: one person after the other -->
        <ul v-else class="mt-6 space-y-7" data-name="Departments">
          <li v-for="g in groups" :key="g.name" :data-dept="g.name">
            <h3 class="font-semibold text-lg tracking-tight">{{ g.name }}</h3>
            <div v-for="a in g.agents" :key="a" class="mt-2.5">
              <button type="button" v-to="`/company/${a}`" :data-agent-tile="a" class="flex w-full items-center gap-4 rounded-xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
                <PortraitTile :agent="a" class="h-28 w-26" /><span class="flex-1"><span class="block font-medium">{{ agents[a]!.name }}</span><StatusLabel :status="agentNow(a).status" :word="word(a)" class="mt-1 text-sm" /><span v-if="next(a) || agentNow(a).status === 'waiting'" class="mt-1 block text-muted-foreground text-sm">{{ next(a) ? `Next: ${next(a)!.title.toLowerCase()}` : agentNow(a).text }}</span></span>
              </button>
              <div v-if="agentNow(a).status === 'working' || agentNow(a).status === 'needs'" class="mt-3"><AgentDesk :agent="a" /></div>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </main>
</template>
