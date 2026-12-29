<script setup lang="ts">
import { CheckIcon, Maximize2Icon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Confirmation, ConfirmationAccepted, ConfirmationAction, ConfirmationActions, ConfirmationRejected, ConfirmationRequest } from '../elements/confirmation'
import { directions, pick, question, threads, ui, undoPick } from '../state'
import Preview from './Preview.vue'
import Segments from './Segments.vue'

/** The full decision, inside its thread. */
const emit = defineEmits<{ decided: [] }>()
const router = useRouter()
const shown = ref<'A' | 'B'>('A')
const approval = computed(() => ui.picked ? { id: 'pick', approved: ui.picked !== 'neither' } : { id: 'pick' })
const state = computed(() => ui.picked ? 'approval-responded' : 'approval-requested')
const canUndo = computed(() => threads.page.status !== 'done')
const compare = (query = {}) => router.push({ path: '/projects/landing/decide', query })
function choose() {
  pick(shown.value)
  emit('decided')
}
</script>

<template>
  <Confirmation :approval="approval" :state="state" role="group" :aria-label="question(threads.design)" :class="ui.picked ? 'flex-row items-center bg-card p-3' : 'gap-3 border-ask/50 bg-card p-3 shadow-none'" data-pick>
    <ConfirmationRequest>
      <div class="flex w-full items-center gap-2 pl-1">
        <h3 class="flex-1 text-balance font-semibold text-sm leading-5">{{ question(threads.design) }}</h3>
        <Segments v-model="shown" label="Direction" :options="[['A', 'A'], ['B', 'B']]" />
      </div>
      <Preview :key="shown" :doc="directions[shown].doc" class="fade-in-0 aspect-[16/10] animate-in duration-200" @open="compare({ view: shown })" />
      <p class="px-1 text-muted-foreground"><span class="font-medium text-foreground">{{ directions[shown].name }}.</span> {{ directions[shown].line }}</p>
      <ConfirmationActions class="w-full flex-wrap justify-start self-stretch">
        <ConfirmationAction @click="choose">Pick {{ shown }}</ConfirmationAction>
        <ConfirmationAction variant="outline" data-to="/projects/landing/decide" @click="compare()"><Maximize2Icon />Compare large</ConfirmationAction>
        <ConfirmationAction variant="ghost" @click="compare({ neither: '1' })">Neither, give feedback</ConfirmationAction>
      </ConfirmationActions>
    </ConfirmationRequest>
    <ConfirmationAccepted><CheckIcon class="size-4 text-ok" /><span class="flex-1 font-medium">You picked {{ ui.picked }}</span><Button v-if="canUndo" size="sm" variant="ghost" @click="undoPick">Undo</Button></ConfirmationAccepted>
    <ConfirmationRejected><RefreshCwIcon class="size-4 text-muted-foreground" /><span class="font-medium">You asked for two new directions</span></ConfirmationRejected>
  </Confirmation>
</template>
