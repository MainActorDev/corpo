<script setup lang="ts">
import type { DecisionInfo, QuestionInfo } from '../../../server/src/api-types.ts'
import { EyeOffIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { timeOf } from '../state/format'
import DirectionPictures from './DirectionPictures.vue'
import RoleMark from './RoleMark.vue'

/** The question which page to take, on Needs you and in its thread: small pictures and one way in. Nobody picks from here, because the pages must be seen first. */
const props = defineProps<{ question: QuestionInfo, decision: DecisionInfo, plain?: boolean }>()
const to = computed(() => `/projects/${props.question.projectId}/decide/${props.question.id}`)
</script>

<template>
  <article :class="plain ? 'rounded-md border border-ask/50 bg-card p-3' : 'p-4'" :data-need="question.id" data-decision :role="plain ? 'group' : undefined" :aria-label="plain ? 'Open question' : undefined">
    <div class="flex items-center gap-3">
      <RoleMark v-if="!plain" :name="question.agent.name" class="size-8" />
      <div class="flex-1">
        <h3 class="whitespace-pre-wrap text-balance font-semibold text-base leading-5 [overflow-wrap:anywhere]">{{ question.text }}</h3>
        <p class="data mt-0.5 flex flex-wrap items-center gap-x-3 text-muted-foreground"><template v-if="!plain"><span class="font-sans">{{ question.agent.name }}</span><RouterLink :to="`/projects/${question.projectId}/${question.threadId}`" class="open tap inline-flex items-center font-sans text-foreground">{{ question.threadTitle }}</RouterLink></template><span>asked {{ timeOf(question.createdAt) }}</span><span v-if="decision.round > 1">round {{ decision.round }}</span></p>
      </div>
      <Button class="max-sm:hidden" as-child><RouterLink :to="to" data-compare>Compare and pick</RouterLink></Button>
    </div>
    <DirectionPictures class="mt-3" :short="plain" :decision="decision" :to="to" />
    <p v-if="!decision.looked" class="mt-3 flex items-center gap-1.5 text-[13px] text-muted-foreground" data-not-looked><EyeOffIcon class="size-3.5 shrink-0" />The Designer could not look at its pages</p>
    <Button class="mt-3 w-full sm:hidden" as-child><RouterLink :to="to" data-compare>Compare and pick</RouterLink></Button>
  </article>
</template>
