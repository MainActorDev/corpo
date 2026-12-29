<script setup lang="ts">
import type { AgentId, DocId } from '../../state'
import { ArrowRightIcon, FileTextIcon } from '@lucide/vue'
import { agents, handedTo, paths, sizeOf } from '../../state'
import RoleMark from '../RoleMark.vue'

/** A delivered file: its path, its length and who received it. */
defineProps<{ doc: DocId, by: AgentId }>()
const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <button type="button" :data-doc="doc" class="tap flex min-h-8 w-full items-center gap-2 px-3 text-left outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" @click="emit('open')">
    <FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="data truncate">{{ paths[doc] }}</span><span class="data shrink-0 text-muted-foreground">{{ sizeOf(doc).lines }} lines</span>
    <span v-if="handedTo[doc]" class="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :agent="by" class="size-4" /><ArrowRightIcon class="size-3" /><template v-for="a in handedTo[doc]" :key="a"><RoleMark :agent="a" class="size-4" /><span class="max-md:sr-only">{{ agents[a]!.name }}</span></template></span>
  </button>
</template>
