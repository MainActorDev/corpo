<script setup lang="ts">
import type { PluginInfo, PluginsAnswer } from '../../../../server/src/api-types.ts'
import { useSaved } from '../../state/saved'
import Failed from '../../parts/Failed.vue'
import RoleMark from '../../parts/RoleMark.vue'
import Toggle from '../../parts/Toggle.vue'

/** One agent and the switch that lets it use the plugin. */
const props = defineProps<{ plugin: PluginInfo, agent: PluginInfo['agents'][number], answer: PluginsAnswer }>()
const { value, problem, busy, set, again } = useSaved<boolean>(`access:${props.plugin.id}:${props.agent.id}`, () => props.answer, () => props.agent.allowed,
  allowed => [`/api/plugins/${props.plugin.id}/access`, { agentId: props.agent.id, allowed }], ['/api/plugins'])
</script>

<template>
  <li class="flex-wrap" :data-access="agent.name">
    <RoleMark :name="agent.name" /><span class="flex-1 py-1.5">{{ agent.name }}<span class="block text-muted-foreground text-xs">{{ agent.about }}</span></span>
    <Toggle :model-value="value" :label="`Let the ${agent.name} use ${plugin.name}`" @update:model-value="set" />
    <Failed :problem="problem" :busy="busy" what="Not saved." class="w-full pb-2" @again="again" />
  </li>
</template>
