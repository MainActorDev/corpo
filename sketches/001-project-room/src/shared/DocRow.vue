<script setup lang="ts">
import type { DocId } from './story'
import { ChevronRightIcon, FileTextIcon } from '@lucide/vue'
import { agents, docs } from './story'

defineProps<{ doc: DocId, title?: string, sub?: string }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    type="button" data-open-doc
    class="group/doc flex w-full items-center gap-3 rounded-lg bg-muted/60 p-2.5 pr-3 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
    @click="$emit('open')"
  >
    <span class="flex size-10 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground shadow-xs">
      <FileTextIcon class="size-5" />
    </span>
    <span class="flex-1">
      <span class="block truncate font-medium text-sm">{{ title ?? docs[doc].title }}</span>
      <span class="block truncate text-muted-foreground text-xs">{{ sub ?? agents[docs[doc].by].name }}</span>
    </span>
    <ChevronRightIcon class="size-4 shrink-0 text-muted-foreground transition-transform group-hover/doc:translate-x-0.5" />
  </button>
</template>
