<script setup lang="ts">
import type { KeysAnswer } from '../../../server/src/api-types.ts'
import { KeyRoundIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useAnswer } from '../state/live'

/** The first step, while no agent can think. It goes away by itself. */
const answer = useAnswer<KeysAnswer>('/api/keys')
const missing = computed(() => answer.data?.keys.some(k => k.name === 'zai' && !k.saved) ?? false)
</script>

<template>
  <section v-if="missing" class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border bg-card p-3" aria-labelledby="add-key" data-add-key>
    <KeyRoundIcon class="size-4 shrink-0 text-ask max-sm:hidden" />
    <div class="min-w-56 flex-1"><h2 id="add-key" class="font-semibold text-sm">Add your AI key</h2><p class="mt-0.5 text-[13px] text-muted-foreground leading-5">Agents think with a model at z.ai that you pay for by use. Until its key is saved, no agent can work.</p></div>
    <Button as-child class="max-sm:w-full"><RouterLink to="/settings/secrets">Open Secrets</RouterLink></Button>
  </section>
</template>
