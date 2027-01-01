<script setup lang="ts">
import type { BriefInfo, BriefMark, Read } from '../../../../server/src/api-types.ts'
import { useSaved } from '@web/state/saved'
import { briefMarks } from '../state'
import Marks from './Marks.vue'

/** The mark of a whole brief. `answer` is what the page shows, and it says when a change has arrived there. */
const props = defineProps<{ brief: BriefInfo, answer: Read }>()
const { value, problem, busy, set, again } = useSaved<BriefMark | null>(`mark:${props.brief.id}`, () => props.answer, () => props.brief.mark, mark => [`/api/briefs/${props.brief.id}/mark`, { mark }], [`/api/projects/${props.brief.projectId}/briefs`, `/api/briefs/${props.brief.id}`])
</script>

<template><Marks :mark="value" :options="briefMarks" :label="`Your mark for ${brief.title}`" :problem="problem" :busy="busy" @set="set" @again="again" /></template>
