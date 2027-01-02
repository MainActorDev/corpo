<script setup lang="ts">
import type { PluginInfo } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import Head from '../../parts/Head.vue'
import RoleMark from '../../parts/RoleMark.vue'

/** The agents that may use the tools of a plugin. It only lists them: the switch is on the page of each agent. */
const props = defineProps<{ plugin: PluginInfo }>()
const agents = computed(() => props.plugin.agents.filter(a => a.allowed))
</script>

<template>
  <section data-name="Agents">
    <Head as="h3" title="Agents that may use its tools" :count="agents.length" />
    <ul v-if="agents.length" class="divide-y divide-border/60 border-t"><li v-for="a in agents" :key="a.id" class="flex min-h-9 items-center gap-3 px-4 text-[13px] max-md:min-h-11"><RoleMark :name="a.name" /><RouterLink :to="`/company/${a.id}`" class="open tap inline-flex items-center [overflow-wrap:anywhere]">{{ a.name }}</RouterLink></li></ul>
    <p class="border-y px-4 py-2.5 text-[13px] text-muted-foreground" data-agents-says>{{ agents.length ? 'You change this on the page of the agent.' : 'No agent may use them yet. You allow it on the page of the agent.' }}</p>
  </section>
</template>
