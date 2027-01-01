<script setup lang="ts">
import type { DashboardAnswer } from '../missing'
import { PauseCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import QuestionCard from '@web/parts/QuestionCard.vue'
import { scheduleAt } from '@web/state/schedules'
import { computed, nextTick, ref } from 'vue'
import { past } from '../words'
import More from './More.vue'

/** What waits for the owner. Questions come first, because they can be answered right here. */
const props = defineProps<{ d: DashboardAnswer, most: number }>()
const emit = defineEmits<{ reload: [] }>()
const total = computed(() => props.d.questions.length + props.d.paused.length)
const questions = computed(() => props.d.questions.slice(0, props.most))
const paused = computed(() => props.d.paused.slice(0, Math.max(0, props.most - questions.value.length)))
const more = computed(() => total.value - questions.value.length - paused.value.length)
const late = ref('')
const heading = ref<HTMLElement | null>(null)
/** The card with the focus goes away. With the last one this whole card goes, and the page takes the focus. */
async function answered() {
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}
</script>

<template>
  <section class="@container overflow-hidden rounded-lg border border-ask/60 bg-card" aria-labelledby="needs" data-card="needs">
    <div class="flex min-h-10 items-center gap-2 border-b border-ask/30 bg-ask/10 px-4 max-md:min-h-11">
      <h2 id="needs" ref="heading" tabindex="-1" class="font-semibold text-sm outline-none" data-needs-title><span data-n="needs.total">{{ total }}</span> {{ total === 1 ? 'thing needs' : 'things need' }} you</h2>
      <span class="flex-1" />
      <More v-if="more" to="/needs"><span><span data-n="needs.more">{{ more }}</span> more in Needs you</span></More>
    </div>
    <p v-if="late" role="status" class="border-b px-4 py-2 text-[13px] text-muted-foreground"><span class="text-foreground">This was already answered:</span> {{ late }}</p>
    <div class="divide-y">
      <QuestionCard v-for="q in questions" :key="q.id" short :question="q" @late="late = q.text; emit('reload')" @answered="answered" />
      <article v-for="p in paused" :key="p.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3" data-paused-card>
        <PauseCircleIcon class="size-6 shrink-0 self-start text-ask" :stroke-width="1.5" />
        <div class="min-w-44 flex-1 [overflow-wrap:anywhere]"><h3 class="line-clamp-2 font-semibold text-sm leading-5">{{ p.title }} is paused</h3><p class="text-[13px] text-muted-foreground leading-5">Three days in a row did not end well. Paused <span class="data" :data-n="`paused.${p.id}.at`">{{ past(p.since) }}</span></p></div>
        <Button variant="outline" as-child class="max-md:w-full"><RouterLink :to="scheduleAt(p.projectId, p.id)">See what went wrong</RouterLink></Button>
      </article>
    </div>
  </section>
</template>
