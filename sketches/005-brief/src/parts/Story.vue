<script setup lang="ts">
import type { BriefInfo, BriefStory, Read, StoryMark } from '../../../../server/src/api-types.ts'
import { ExternalLinkIcon } from '@lucide/vue'
import { useSaved } from '@web/state/saved'
import { computed } from 'vue'
import { siteOf, storyMarks } from '../state'
import Marks from './Marks.vue'

/** One story. Every text is from strangers and is shown as text. The site stands next to the link, so that nobody has to trust the title. */
const props = defineProps<{ brief: BriefInfo, story: BriefStory, answer: Read, size: 'lead' | 'normal' | 'read', wide?: boolean }>()
const link = computed(() => siteOf(props.story.address))
const { value, problem, busy, set, again } = useSaved<StoryMark | null>(`mark:${props.brief.id}:${props.story.nr}`, () => props.answer, () => props.story.mark, mark => [`/api/briefs/${props.brief.id}/stories/${props.story.nr}/mark`, { mark }], [`/api/projects/${props.brief.projectId}/briefs`, `/api/briefs/${props.brief.id}`])
const titles = { lead: 'text-xl leading-7', normal: 'text-base leading-6', read: 'text-lg leading-7' }
</script>

<template>
  <!-- Over both columns of the front page, the reason and the marks stand beside the story. -->
  <article :class="['[overflow-wrap:anywhere]', wide ? 'grid gap-x-8 lg:grid-cols-2' : 'flex flex-col']" :data-story="story.nr">
    <div>
      <p class="text-muted-foreground text-xs leading-5">{{ story.topic }}</p>
      <h3 :class="['text-pretty font-semibold tracking-tight', titles[size]]"><a v-if="link" :href="link.href" target="_blank" rel="noopener noreferrer" class="open" data-source>{{ story.title }}<span class="sr-only"> (opens {{ link.site }} in a new tab)</span></a><template v-else>{{ story.title }}</template></h3>
      <p class="mt-0.5 flex flex-wrap items-center gap-x-3 text-muted-foreground text-xs leading-5"><span>{{ story.source }}</span><span v-if="link" class="data flex items-center gap-1" data-site><ExternalLinkIcon class="size-3 shrink-0" aria-hidden="true" /><span>{{ link.site }}</span></span></p>
      <p :class="['mt-2', size === 'read' ? 'text-base leading-7' : 'text-sm leading-6']">{{ story.text }}</p>
    </div>
    <div :class="wide && 'lg:pt-3'">
      <p :class="['mt-2 border-l-2 border-foreground/30 pl-3', size === 'read' ? 'text-base leading-7' : 'text-sm leading-6']"><span class="font-medium">Why it matters:</span> {{ story.why }}</p>
      <Marks class="mt-3" :mark="value" :options="storyMarks" :label="`Your mark for the story ${story.title}`" :problem="problem" :busy="busy" @set="set" @again="again" />
    </div>
  </article>
</template>
