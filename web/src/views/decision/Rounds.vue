<script setup lang="ts">
import type { DecisionAnswer, DecisionInfo } from '../../../../server/src/api-types.ts'
import { ArrowRightIcon } from '@lucide/vue'
import { computed } from 'vue'
import { timeOf, when } from '../../state/format'
import Head from '../../parts/Head.vue'

/** What was asked and answered before: each earlier round with its two pages, and every pick that was taken back. */
const props = defineProps<{ answer: DecisionAnswer }>()
const said = (d: DecisionInfo) => !d.answer ? 'Closed without an answer' : d.answer.pick === 'neither' ? 'You picked neither' : `You picked ${d.answer.pick}`
const rounds = computed(() => [...props.answer.earlier].reverse())
</script>

<template>
  <section v-if="rounds.length" data-name="Earlier rounds">
    <Head title="Earlier rounds" :count="rounds.length" />
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="d in rounds" :key="d.id">
        <RouterLink :to="`/projects/${answer.project.id}/decide/${d.id}`" class="tap flex items-start gap-3 px-4 py-2 text-[13px] leading-5 outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" :data-round="d.round">
          <span class="flex-1 [overflow-wrap:anywhere]">
            <span class="block font-medium">Round {{ d.round }}. {{ said(d) }}</span>
            <span class="block text-muted-foreground">A, {{ d.directions[0].name }}. B, {{ d.directions[1].name }}.</span>
            <span v-if="d.answer?.feedback" class="mt-1 block whitespace-pre-wrap" data-feedback>{{ d.answer.feedback }}</span>
          </span>
          <span v-if="d.answer" class="data text-muted-foreground">{{ when(d.answer.at) }}</span><ArrowRightIcon class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        </RouterLink>
      </li>
    </ul>
  </section>
  <section v-if="answer.undone.length" :class="rounds.length ? 'border-t' : ''" data-name="Taken back">
    <Head title="Taken back" :count="answer.undone.length" />
    <ul class="divide-y divide-border/60 border-t"><li v-for="u in answer.undone" :key="u.at" class="flex min-h-9 items-center gap-3 px-4 text-[13px]" data-undone><span class="flex-1">You picked {{ u.pick }} and took it back</span><span class="data text-muted-foreground">{{ when(u.at) }} to {{ timeOf(u.undoneAt) }}</span></li></ul>
  </section>
</template>
