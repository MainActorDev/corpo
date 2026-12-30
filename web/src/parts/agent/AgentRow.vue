<script setup lang="ts">
import type { AgentLine } from '../../../../server/src/api-types.ts'
import { useRouter } from 'vue-router'
import { limitWord } from '../../state/agents'
import { now } from '../../state/clock'
import { count, span, statusOf } from '../../state/format'
import RoleMark from '../RoleMark.vue'
import StatusLabel from '../StatusLabel.vue'

/** One agent in the table of the company. The whole row opens its profile, and so does its name. */
const props = defineProps<{ agent: AgentLine, inside?: boolean }>()
const router = useRouter()
const minutes = (ms: number) => limitWord('ms', Math.round(ms / 60_000) * 60_000)
const used = (n: NonNullable<AgentLine['now']>) => n.usedMs + (n.runningSince === null ? 0 : Math.max(0, now.value - n.runningSince))
const open = () => router.push(`/company/${props.agent.id}`)
</script>

<template>
  <!-- The Coordinator gives out the work, so its line says that. -->
  <tr v-if="agent.builtin === 'coordinator'" class="h-11 cursor-pointer" :data-agent-row="agent.name" @click="open">
    <td><span class="flex items-center gap-2.5"><RoleMark :name="agent.name" class="size-6" /><span><RouterLink :to="`/company/${agent.id}`" class="open tap flex max-w-80 items-center font-medium max-xl:max-w-56" @click.stop><span class="truncate">{{ agent.name }}</span></RouterLink><StatusLabel v-if="agent.now" :status="statusOf[agent.now.state]" class="flex md:hidden" /></span></span></td>
    <td colspan="7" class="w-full max-w-0 text-muted-foreground max-md:hidden"><span class="flex items-center gap-3"><span class="truncate">{{ agent.about }}</span><StatusLabel v-if="agent.now" :status="statusOf[agent.now.state]" /></span></td>
  </tr>
  <tr v-else :class="['h-14 cursor-pointer', agent.paused && 'text-muted-foreground']" :data-agent-row="agent.name" :data-paused="agent.paused || undefined" @click="open">
    <td>
      <span :class="['flex items-center gap-2.5', inside && 'md:pl-6']"><RoleMark :name="agent.name" :class="agent.paused ? 'size-7 text-muted-foreground' : 'size-7'" /><span>
        <RouterLink :to="`/company/${agent.id}`" class="open tap flex max-w-80 items-center font-medium max-xl:max-w-56" @click.stop><span class="truncate">{{ agent.name }}</span></RouterLink>
        <span class="block max-w-80 truncate text-muted-foreground text-xs max-xl:max-w-56 max-md:hidden">{{ agent.about }}</span>
        <span class="flex gap-3 text-muted-foreground text-xs md:hidden"><StatusLabel v-if="agent.now" :status="statusOf[agent.now.state]" /><span v-if="agent.paused">Paused</span><span v-else-if="!agent.now">Free for work</span></span>
      </span></span>
    </td>
    <td class="w-full max-w-0 max-md:hidden" data-now>
      <template v-if="agent.now"><p class="truncate">{{ agent.now.title }}</p><p class="flex items-center gap-3"><StatusLabel :status="statusOf[agent.now.state]" /><span v-if="agent.paused" class="border-l pl-3 text-muted-foreground text-xs">Paused</span></p></template>
      <span v-else class="text-muted-foreground">{{ agent.paused ? 'Paused' : 'Free for work' }}</span>
    </td>
    <td class="data text-muted-foreground max-lg:hidden" data-run-time>{{ agent.now && agent.now.state !== 'waiting' ? `${span(used(agent.now))} of ${span(agent.now.limitMs)}` : 'no run' }}</td>
    <td class="data max-xl:hidden"><span class="block max-w-40 truncate" :title="agent.model?.name">{{ agent.model?.name ?? 'none' }}</span></td>
    <td class="data max-xl:hidden" :title="agent.tools.join(', ')" data-tools>{{ agent.tools.length }}<span class="sr-only"> tools: {{ agent.tools.join(', ') }}</span></td>
    <td class="data max-sm:hidden">{{ minutes(agent.usedTodayMs) }}</td>
    <td class="num data max-xl:hidden">{{ agent.runsWeek }}</td><td class="num data max-xl:hidden">{{ count(agent.tokensWeek) }}</td>
  </tr>
</template>
