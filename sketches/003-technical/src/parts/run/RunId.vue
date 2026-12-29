<script setup lang="ts">
import type { ThreadId } from '../../state'
import { clocks } from '../../state'
import CopyText from './CopyText.vue'

/** The one way to show a run: its ID, and a click copies it. */
defineProps<{ thread: ThreadId }>()
</script>

<template>
  <CopyText v-if="clocks[thread]!.start" :text="clocks[thread]!.id" what="the run ID" /><span v-else class="data text-muted-foreground">not started</span>
</template>
