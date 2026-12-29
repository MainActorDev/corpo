<script setup lang="ts">
import type { ModelsAnswer } from '../../../server/src/api-types.ts'
import { BrainCircuitIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useAnswer } from '../state/live'
import { noModel } from '../state/models'

/** The first step, while no agent can think. It goes away by itself. */
const answer = useAnswer<ModelsAnswer>('/api/models')
const missing = computed(() => !!answer.data && noModel(answer.data))
</script>

<template>
  <section v-if="missing" class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border bg-card p-3" aria-labelledby="add-key" data-add-key>
    <BrainCircuitIcon class="size-4 shrink-0 text-ask max-sm:hidden" />
    <div class="min-w-56 flex-1"><h2 id="add-key" class="font-semibold text-sm">Add an AI provider</h2><p class="mt-0.5 text-[13px] text-muted-foreground leading-5">Agents think with a model that you choose: from a service with your own key, or on this machine. Until there is one, no agent can work.</p></div>
    <Button as-child class="max-sm:w-full"><RouterLink to="/settings/models">Open AI models</RouterLink></Button>
  </section>
</template>
