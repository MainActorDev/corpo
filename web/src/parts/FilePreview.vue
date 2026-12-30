<script setup lang="ts">
import type { VersionInfo } from '../../../server/src/api-types.ts'
import { refDebounced } from '@vueuse/core'
import { computed } from 'vue'
import { isMarkdown, useFileText } from '../state/file-text'
import { titleOf } from '../state/files'
import Loading from './Loading.vue'
import { MarkdownText } from './markdown'
import PageFrame from './PageFrame.vue'
import ScaledPage from './ScaledPage.vue'

/** The start of a file beside the list, cropped at the bottom. Text lies on it as paper. A page of the Designer is shown as a page. */
const props = defineProps<{ path: string, version: VersionInfo }>()
const START = 6000
// The pointer passes over many lines on its way, and only the one where it stays is loaded.
const now = refDebounced(computed(() => ({ path: props.path, version: props.version })), 150)
const { text, problem, load } = useFileText(() => now.value.version.direction ? undefined : now.value.version.versionId)
</script>

<template>
  <div class="relative overflow-hidden bg-inset" :data-preview="now.path">
    <PageFrame v-if="now.version.direction" :key="now.version.versionId" class="absolute inset-0" :version-id="now.version.versionId" view="laptop" :title="`Page ${titleOf(now.path, now.version)}`" />
    <Loading v-else-if="text === null" :problem="problem" @retry="load" />
    <div v-else class="mx-[7%] mt-[5%] overflow-hidden rounded-t-sm bg-card ring-1 ring-border" inert aria-hidden="true">
      <ScaledPage :width="560"><div class="px-10 pt-9 pb-24"><MarkdownText v-if="isMarkdown(now.path)" :text="text.slice(0, START)" /><pre v-else class="code whitespace-pre-wrap [overflow-wrap:anywhere]">{{ text.slice(0, START) }}</pre></div></ScaledPage>
    </div>
  </div>
</template>
