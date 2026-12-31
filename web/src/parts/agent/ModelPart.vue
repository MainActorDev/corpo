<script setup lang="ts">
import type { AgentDetail, ModelsAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { touches } from '../../state/agents'
import { useAnswer } from '../../state/live'
import { BACKUP_IS_FIRST, backupOptions, modelOptions } from '../../state/models'
import { isRefused, useSaved } from '../../state/saved'
import Failed from '../Failed.vue'
import Head from '../Head.vue'
import Loading from '../Loading.vue'
import Pick from '../Pick.vue'

/** What the agent thinks with. Saved as soon as it is picked, as in Settings. */
const props = defineProps<{ agent: AgentDetail }>()
const models = useAnswer<ModelsAnswer>('/api/models')
const use = computed(() => models.data?.uses.find(u => u.agent.id === props.agent.id))
const choice = computed(() => use.value?.choice ?? '')
const shows = [...touches(props.agent.id), '/api/spend', '/api/limits']
const saved = useSaved<string>(`choose-model:${props.agent.id}`, () => models.data, () => choice.value, v => ['/api/models/choose', { agentId: props.agent.id, modelId: v || null }], shows)
const backup = useSaved<string>(`choose-backup:${props.agent.id}`, () => models.data, () => use.value?.backup ?? 'same', v => ['/api/models/choose-backup', { agentId: props.agent.id, backup: v }], shows, true)
</script>

<template>
  <section class="pb-3" data-name="Model">
    <Head title="Model" as="h3" />
    <Loading v-if="!models.data" :problem="models.problem" @retry="models.reload" />
    <div v-else-if="!models.data.models.length" class="flex flex-wrap items-center gap-3 px-4 text-[13px]" data-no-models><p class="flex-1 text-muted-foreground">There is no AI model yet, so it cannot work.</p><Button size="sm" variant="outline" as-child><RouterLink to="/settings/models">Open AI models</RouterLink></Button></div>
    <div v-else class="px-4">
      <Pick :label="`Model of ${agent.name}`" :model-value="saved.value.value" :options="modelOptions(models.data)" @update:model-value="saved.set" />
      <Failed class="mt-2" :problem="saved.problem.value" :busy="saved.busy.value" what="Not saved." @again="saved.again" />
      <label for="agent-backup" class="mt-3 mb-1.5 block text-[13px]">Backup model</label>
      <Pick id="agent-backup" :label="`Backup model for ${agent.name}`" :model-value="backup.value.value" :options="backupOptions(models.data, saved.value.value, backup.value.value)" @update:model-value="backup.set" />
      <p v-if="use?.noBackup === 'first'" class="mt-1.5 text-[13px]" data-no-backup>{{ BACKUP_IS_FIRST }}</p>
      <template v-if="backup.problem.value"><p v-if="isRefused(backup.problem.value)" role="alert" class="mt-2 text-[13px] text-bad [overflow-wrap:anywhere]">{{ backup.problem.value.message }}</p><Failed v-else class="mt-2" :problem="backup.problem.value" :busy="backup.busy.value" what="Not saved." @again="backup.again" /></template>
      <p class="mt-1.5 text-muted-foreground text-xs">Both count at once, also for work that has started.</p>
    </div>
  </section>
</template>
