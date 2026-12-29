<script setup lang="ts">
import type { DocId } from './story'
import { CheckIcon, RefreshCwIcon } from '@lucide/vue'
import { computed } from 'vue'
import {
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
} from '../elements/confirmation'
import DirectionArt from './DirectionArt.vue'
import { pick, ui } from './story'

const emit = defineEmits<{ doc: [doc: DocId], decided: [] }>()

const approval = computed(() => ui.picked ? { id: 'pick', approved: ui.picked !== 'neither' } : { id: 'pick' })
const state = computed(() => ui.picked ? 'approval-responded' : 'approval-requested')
const options = [
  { key: 'A', dir: 'a', doc: 'direction-a', name: 'product first' },
  { key: 'B', dir: 'b', doc: 'direction-b', name: 'story first' },
] as const

function choose(c: 'A' | 'B' | 'neither') {
  pick(c)
  emit('decided')
}
</script>

<template>
  <Confirmation :approval="approval" :state="state" role="group" aria-label="Pick a direction" class="gap-4 p-4 shadow-sm" data-pick>
    <ConfirmationTitle class="flex items-center gap-2 text-foreground">
      <ConfirmationRequest><span class="font-semibold text-base">Which direction should I finish?</span></ConfirmationRequest>
      <ConfirmationAccepted><CheckIcon class="size-4 text-green-600 dark:text-green-400" /><span>You picked {{ ui.picked }}</span></ConfirmationAccepted>
      <ConfirmationRejected><RefreshCwIcon class="size-4 text-muted-foreground" /><span>You asked for two new directions</span></ConfirmationRejected>
    </ConfirmationTitle>
    <div class="grid w-full grid-cols-2 gap-4">
      <div v-for="o in options" v-show="!ui.picked || ui.picked === 'neither' || ui.picked === o.key" :key="o.key" :class="ui.picked === 'neither' && 'opacity-50'">
        <button
          type="button" :aria-label="`Preview direction ${o.key}`"
          class="block w-full overflow-hidden rounded-md outline-none ring-1 ring-border transition-shadow hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring"
          @click="emit('doc', o.doc)"
        >
          <DirectionArt :dir="o.dir" />
        </button>
        <div class="mt-3 space-y-2">
          <p class="text-foreground text-sm">{{ o.key }}, {{ o.name }}</p>
          <ConfirmationActions>
            <ConfirmationAction class="w-full" @click="choose(o.key)">Pick {{ o.key }}</ConfirmationAction>
          </ConfirmationActions>
        </div>
      </div>
    </div>
    <ConfirmationActions class="self-stretch">
      <ConfirmationAction variant="outline" class="w-full" @click="choose('neither')">Neither</ConfirmationAction>
    </ConfirmationActions>
  </Confirmation>
</template>
