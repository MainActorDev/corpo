<script setup lang="ts">
import { computed } from 'vue'
import { Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle } from '../elements/confirmation'
import { accept, extend, threads } from './story'

const emit = defineEmits<{ decided: [] }>()
const stopped = computed(() => threads.examples.status === 'stopped')

function run(action: () => void) {
  action()
  emit('decided')
}
</script>

<template>
  <Confirmation v-if="stopped" :approval="{ id: 'limit' }" state="approval-requested" role="group" aria-label="Time limit reached" class="gap-3 p-4 shadow-sm" data-limit>
    <ConfirmationTitle class="block text-foreground">
      <span class="block font-semibold text-base">3 of 5 examples found. Keep looking?</span>
    </ConfirmationTitle>
    <div class="flex w-full gap-1.5" aria-hidden="true">
      <span v-for="n in 5" :key="n" :class="['h-1.5 flex-1 rounded-full', n <= 3 ? 'bg-primary' : 'bg-primary/20']" />
    </div>
    <ConfirmationActions class="flex-wrap">
      <ConfirmationAction variant="outline" @click="run(accept)">Accept as is</ConfirmationAction>
      <ConfirmationAction @click="run(extend)">Give 10 more min</ConfirmationAction>
    </ConfirmationActions>
  </Confirmation>
</template>
