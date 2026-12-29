<script setup lang="ts">
import type { PostInfo } from '../../../../server/src/api-types.ts'
import { CheckCircleIcon } from '@lucide/vue'
import WebMark from '../../parts/WebMark.vue'

/** Corpo itself says that a thread is finished, and which files it made. */
defineProps<{ project: string, finished: NonNullable<PostInfo['finished']>, time: string }>()
const link = 'open [overflow-wrap:anywhere] max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center'
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 pl-8.5 text-[13px] text-muted-foreground max-md:pl-0" data-finished-line>
    <CheckCircleIcon class="size-3.5 shrink-0 text-ok" /><RouterLink :to="`/projects/${project}/${finished.threadId}`" :class="[link, 'text-foreground']">{{ finished.title }}</RouterLink><span>is finished</span>
    <template v-for="f in finished.files" :key="f.versionId"><RouterLink :to="{ path: `/projects/${project}/${finished.threadId}`, query: { file: f.versionId } }" :class="['data', link, 'text-foreground']" :data-finished-file="f.path">{{ f.path }}</RouterLink><WebMark v-if="f.untrusted" /></template>
    <span class="data">{{ time }}</span>
  </div>
</template>
