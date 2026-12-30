<script setup lang="ts">
import type { AgentDetail, ModelsAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { touches } from '../../state/agents'
import { useAnswer } from '../../state/live'
import { modelOptions } from '../../state/models'
import { useSaved } from '../../state/saved'
import Failed from '../Failed.vue'
import Head from '../Head.vue'
import Loading from '../Loading.vue'
import Pick from '../Pick.vue'

/** What the agent thinks with. Saved as soon as it is picked, as in Settings. */
const props = defineProps<{ agent: AgentDetail }>()
const models = useAnswer<ModelsAnswer>('/api/models')
const choice = computed(() => models.data?.uses.find(u => u.agent.id === props.agent.id)?.choice ?? '')
const saved = useSaved<string>(`choose-model:${props.agent.id}`, () => models.data, () => choice.value, v => ['/api/models/choose', { agentId: props.agent.id, modelId: v || null }], [...touches(props.agent.id), '/api/spend', '/api/limits'])
</script>

<template>
  <section class="pb-3" data-name="Model">
    <Head title="Model" as="h3" />
    <Loading v-if="!models.data" :problem="models.problem" @retry="models.reload" />
    <div v-else-if="!models.data.models.length" class="flex flex-wrap items-center gap-3 px-4 text-[13px]" data-no-models><p class="flex-1 text-muted-foreground">There is no AI model yet, so it cannot work.</p><Button size="sm" variant="outline" as-child><RouterLink to="/settings/models">Open AI models</RouterLink></Button></div>
    <div v-else class="px-4">
      <Pick :label="`Model of ${agent.name}`" :model-value="saved.value.value" :options="modelOptions(models.data)" @update:model-value="saved.set" />
      <p class="mt-1.5 text-muted-foreground text-xs">Counts at once, also for work that has started.</p>
      <Failed class="mt-2" :problem="saved.problem.value" :busy="saved.busy.value" what="Not saved." @again="saved.again" />
    </div>
  </section>
</template>
