<script setup lang="ts">
import type { ThreadId } from '../../state'
import { computed } from 'vue'
import { count, factsOf, model, took } from '../../state'
import RunId from './RunId.vue'

/** One line of facts about a run, for a post in the chat. */
const props = defineProps<{ thread: ThreadId }>()
const f = computed(() => factsOf(props.thread))
</script>

<template>
  <p class="data flex flex-wrap items-center gap-x-3 text-muted-foreground" data-runline>
    <RunId :thread="thread" /><span>{{ model.id }}</span><span>{{ took(f.seconds) }}</span><span>{{ count(f.input) }} in, {{ count(f.output) }} out</span><span>{{ f.calls }} calls<span v-if="f.failed" class="text-bad">, {{ f.failed }} failed</span></span>
  </p>
</template>
