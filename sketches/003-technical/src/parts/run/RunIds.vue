<script setup lang="ts">
import type { Thread } from '../../state'
import { model, run } from '../../state'
import CopyText from './CopyText.vue'
import RunId from './RunId.vue'

/** What a run is: its ID, its model, and its branch where it writes code. */
defineProps<{ thread: Thread }>()
</script>

<template>
  <span class="data flex items-center gap-x-4 text-muted-foreground"><RunId :thread="thread.id" /><span>{{ model.id }}</span><CopyText v-if="thread.id === 'form'" :text="run.branch" what="the branch" /></span>
</template>
