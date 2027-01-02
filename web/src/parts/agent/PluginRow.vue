<script setup lang="ts">
import type { AgentAnswer } from '../../../../server/src/api-types.ts'
import { touches } from '../../state/agents'
import { useSaved } from '../../state/saved'
import Failed from '../Failed.vue'
import PluginMark from '../PluginMark.vue'
import Toggle from '../Toggle.vue'

/** One plugin and the switch that lets this agent use it. */
const props = defineProps<{ plugin: AgentAnswer['agent']['plugins'][number], answer: AgentAnswer, /** What it brings, for a plugin that the owner installed. */ tools?: readonly { name: string, does: string }[] }>()
const { value, problem, busy, set, again } = useSaved<boolean>(`access:${props.plugin.id}:${props.answer.agent.id}`, () => props.answer, () => props.plugin.allowed,
  allowed => [`/api/plugins/${props.plugin.id}/access`, { agentId: props.answer.agent.id, allowed }], touches(props.answer.agent.id))
</script>

<template>
  <li class="flex min-h-9 flex-wrap items-center gap-3 px-4 text-[13px] max-md:min-h-11" :data-access="plugin.name">
    <PluginMark :id="plugin.id" /><RouterLink :to="`/plugins/${plugin.id}`" class="tap flex flex-1 items-center rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">{{ plugin.name }}</RouterLink>
    <Toggle :model-value="value" :label="`Let the ${answer.agent.name} use ${plugin.name}`" @update:model-value="set" />
    <ul v-if="tools?.length" class="w-full space-y-0.5 pb-2 pl-8 text-muted-foreground text-xs leading-5" :aria-label="`Tools of ${plugin.name}`" data-plugin-tools><li v-for="t in tools" :key="t.name" class="[overflow-wrap:anywhere]"><span class="data text-foreground">{{ t.name }}</span> {{ t.does }}</li></ul>
    <Failed :problem="problem" :busy="busy" what="Not saved." class="w-full pb-2" @again="again" />
  </li>
</template>
