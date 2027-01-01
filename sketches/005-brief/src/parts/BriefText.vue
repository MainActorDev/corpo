<script setup lang="ts">
import type { BriefInfo, Read } from '../../../../server/src/api-types.ts'
import { AlertCircleIcon, ClockAlertIcon } from '@lucide/vue'
import { computed } from 'vue'
import { longDay, markWord, minutesToRead, siteOf, storiesWord } from '../state'
import BriefMark from './BriefMark.vue'
import Story from './Story.vue'

/** A whole brief. "front" fills the width of Home, "read" is one column for reading. */
const props = defineProps<{ brief: BriefInfo, answer: Read, look: 'front' | 'read', late: string, project?: string }>()
/** On the front page the first story stands over both columns. So does the last one when it would stand alone. */
const wide = (i: number) => i === 0 || i === props.brief.stories.length - 1 && props.brief.stories.length % 2 === 0
const facts = computed(() => [longDay(props.brief.day), `${minutesToRead(props.brief)} min to read`, storiesWord(props.brief.stories.length), ...props.project ? [props.project] : []])
</script>

<template>
  <div :class="look === 'read' && 'mx-auto w-full max-w-[42rem]'" :data-brief="brief.id">
    <header :class="['[overflow-wrap:anywhere]', look === 'front' ? 'px-4 pt-5 pb-5' : 'px-4 pt-6 pb-5']">
      <p class="flex flex-wrap gap-x-4 text-[13px] text-muted-foreground"><span v-for="f in facts" :key="f">{{ f }}</span><span v-if="brief.mark" class="text-foreground" data-marked>You marked it: {{ markWord(brief.mark) }}</span></p>
      <h2 tabindex="-1" :class="['mt-1 max-w-[56rem] text-balance font-semibold tracking-tight outline-none', look === 'front' ? 'text-3xl leading-9 max-md:text-2xl max-md:leading-8' : 'text-2xl leading-8']" data-brief-title>{{ brief.title }}</h2>
      <p v-if="brief.intro" class="mt-1.5 max-w-[42rem] text-base text-muted-foreground leading-6">{{ brief.intro }}</p>
      <p v-if="late" class="mt-2.5 flex items-start gap-2 text-[13px] leading-5" data-late><ClockAlertIcon class="mt-0.5 size-4 shrink-0 text-ask" />{{ late }}</p>
    </header>
    <ol v-if="brief.stories.length" :class="look === 'front' ? 'grid border-t lg:grid-cols-2' : 'border-t'" aria-label="Stories">
      <li v-for="(s, i) in brief.stories" :key="s.nr" :class="look === 'front' ? ['px-4 py-5 max-lg:[&:not(:first-child)]:border-t', i && 'lg:border-t', wide(i) ? 'lg:col-span-2' : i % 2 && 'lg:border-r'] : 'px-4 py-6 [&:not(:first-child)]:border-t'"><Story :brief="brief" :story="s" :answer="answer" :size="look === 'read' ? 'read' : i ? 'normal' : 'lead'" :wide="look === 'front' && wide(i)" :class="look === 'front' && !wide(i) && 'max-w-[44rem]'" /></li>
    </ol>
    <section v-if="brief.failed.length" class="border-t px-4 py-3 text-[13px]" data-failed-sources>
      <h3 class="flex items-center gap-2 font-medium"><AlertCircleIcon class="size-3.5 shrink-0 text-ask" />{{ brief.failed.length === 1 ? 'One source could not be read' : `${brief.failed.length} sources could not be read` }}</h3>
      <ul class="mt-0.5 pl-5.5 text-muted-foreground"><li v-for="f in brief.failed" :key="f.address" class="[overflow-wrap:anywhere]"><span class="data text-foreground">{{ siteOf(f.address)?.site ?? f.address }}</span>: {{ f.why }}</li></ul>
    </section>
    <footer class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-3.5" data-brief-foot>
      <h3 class="font-medium text-[13px]">Was this brief useful?</h3>
      <BriefMark :brief="brief" :answer="answer" />
      <p class="text-muted-foreground text-xs" data-follows>The next brief follows your marks.</p>
    </footer>
  </div>
</template>
