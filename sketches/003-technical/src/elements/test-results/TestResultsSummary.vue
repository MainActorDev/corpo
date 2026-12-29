<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { CheckCircle2, XCircle } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { useTestResultsContext } from './context'

/** The library's three badges as plain words with icons. */
const props = defineProps<{ class?: HTMLAttributes['class'] }>()
const context = useTestResultsContext()
</script>

<template>
  <div v-if="context.summary" :class="cn('data flex items-center gap-3', props.class)">
    <span v-if="context.summary.failed" class="flex items-center gap-1.5 text-bad"><XCircle class="size-3.5" />{{ context.summary.failed }} failed</span>
    <span class="flex items-center gap-1.5 text-ok"><CheckCircle2 class="size-3.5" />{{ context.summary.passed }} passed</span>
  </div>
</template>
