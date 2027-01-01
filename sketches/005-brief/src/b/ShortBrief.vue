<script setup lang="ts">
import type { BriefInfo, BriefsAnswer } from '../../../../server/src/api-types.ts'
import type { Slot } from '../state'
import { ClockAlertIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useAnswer } from '@web/state/live'
import { computed } from 'vue'
import BriefMark from '../parts/BriefMark.vue'
import { briefAt } from '../place'
import { lateWord, longDay, minutesToRead, storiesWord } from '../state'

/** The brief of today in short: title, intro, the titles of the stories, the way to read it, and the mark. */
const props = defineProps<{ slot_: Slot, brief: BriefInfo, named?: boolean }>()
const answer = useAnswer<BriefsAnswer>(() => `/api/projects/${props.slot_.project.id}/briefs`)
const late = computed(() => lateWord(props.slot_.schedule?.runs.find(r => r.task?.taskId === props.brief.taskId)))
</script>

<template>
  <section class="px-4 py-5 [overflow-wrap:anywhere]" :data-short-brief="brief.id" data-today="brief">
    <p class="flex flex-wrap gap-x-4 text-[13px] text-muted-foreground"><span v-if="named" class="text-foreground">{{ slot_.project.name }}</span><span>{{ longDay(brief.day) }}</span><span>{{ minutesToRead(brief) }} min to read</span><span>{{ storiesWord(brief.stories.length) }}</span></p>
    <h2 class="mt-1 max-w-[56rem] text-balance font-semibold text-2xl leading-8 tracking-tight max-md:text-xl max-md:leading-7">{{ brief.title }}</h2>
    <p v-if="brief.intro" class="mt-1 max-w-[42rem] text-muted-foreground text-sm leading-5">{{ brief.intro }}</p>
    <p v-if="late" class="mt-2 flex items-start gap-2 text-[13px] leading-5" data-late><ClockAlertIcon class="mt-0.5 size-4 shrink-0 text-ask" />{{ late }}</p>
    <ol v-if="brief.stories.length" class="mt-3 max-w-[48rem] divide-y divide-border/60 border-y" aria-label="Stories"><li v-for="s in brief.stories" :key="s.nr" class="flex gap-3 py-1.5 text-sm leading-5"><span class="data w-4 shrink-0 text-right text-muted-foreground">{{ s.nr }}</span><span class="line-clamp-2 flex-1">{{ s.title }}</span></li></ol>
    <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3"><Button as-child class="max-sm:w-full"><RouterLink :to="briefAt(brief.id)" data-read>Read the brief</RouterLink></Button><BriefMark v-if="answer.data" :brief="brief" :answer="answer.data" /></div>
  </section>
</template>
