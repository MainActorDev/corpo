<script setup lang="ts">
import type { ThreadId } from '../../state'
import { computed } from 'vue'
import { progressOf, stepNow } from '../../state'
import { stepIcon } from './icons'

/** The step a run is at, in one line. */
const props = defineProps<{ thread: ThreadId, bare?: boolean }>()
const s = computed(() => stepNow(props.thread))
const progress = computed(() => progressOf(props.thread))
</script>

<template>
  <span v-if="s" class="flex items-center gap-2 text-muted-foreground"><component :is="stepIcon(s)" v-if="!bare" class="size-3.5 shrink-0" /><span :class="['truncate', s.kind === 'tool' ? 'data' : 'text-[13px]']"><span v-if="s.kind === 'tool'" class="mr-2">{{ s.tool }}</span><span :class="s.kind === 'tool' && 'text-foreground'">{{ s.arg }}</span></span><span v-if="progress" class="data shrink-0">{{ progress }}</span></span>
</template>
