<script setup lang="ts">
import type { AgentInfo, FileInfo } from '../../../../server/src/api-types.ts'
import { ArrowRightIcon, FileTextIcon } from '@lucide/vue'
import { bytes } from '../../state/format'
import RoleMark from '../RoleMark.vue'
import WebMark from '../WebMark.vue'

/** A saved file: its path, version and size, and who received it. */
defineProps<{ file: FileInfo, thread: string, by?: AgentInfo, given?: AgentInfo[] }>()
</script>

<template>
  <RouterLink :to="{ path: thread, query: { file: file.versionId } }" :data-file="file.path" :class="file.untrusted && 'max-sm:flex-wrap max-sm:gap-y-0 max-sm:py-1.5'" class="tap @container flex min-h-8 w-full items-center gap-2 px-3 text-left outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
    <FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="data truncate">{{ file.path }}</span><span class="data shrink-0 text-muted-foreground">version {{ file.version }}</span><span class="data shrink-0 text-muted-foreground @max-lg:hidden">{{ bytes(file.size) }}</span><WebMark v-if="file.untrusted" />
    <span v-if="by && given?.length" class="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :name="by.name" class="size-4" /><ArrowRightIcon class="size-3" /><template v-for="a in given" :key="a.id"><RoleMark :name="a.name" class="size-4" /><span class="@max-lg:sr-only">{{ a.name }}</span></template></span>
  </RouterLink>
</template>
