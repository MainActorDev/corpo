<script setup lang="ts">
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { plugin } from '../state'
import { deptColour } from './looks'

/** One drawing recipe for every plugin: ink and white on the colour of its department. */
const props = defineProps<{ id: string, class?: string }>()
const colour = computed(() => deptColour[plugin(props.id)?.dept ?? 'Everyone'])
</script>

<template>
  <svg viewBox="0 0 48 48" :class="cn('size-11 shrink-0', props.class)" data-art="plugin" :data-plugin="id" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect width="48" height="48" rx="12" :fill="colour" />
    <g stroke="#1c1714" stroke-width="2.800">
      <template v-if="id === 'web-search'"><path d="m28.500 28.500 7 7" stroke-width="4.500" /><circle cx="21.500" cy="21.500" r="9" fill="#fff" /><path d="M17.500 21.500a4 4 0 0 1 4-4" /></template>
      <template v-else-if="id === 'page-reader'"><path d="M13 12h15l7 7v17H13z" fill="#fff" /><path d="M28 12v7h7M18 25h12M18 30h8" /></template>
      <template v-else-if="id === 'paper-finder'"><path d="M17 11h18v22H17z" fill="#1c1714" /><path d="M13 15h18v22H13z" fill="#fff" /><path d="M18 22h8M18 27h8" /></template>
      <template v-else-if="id === 'survey-reader'"><circle cx="15" cy="15" r="2.500" fill="#1c1714" /><circle cx="15" cy="24" r="2.500" fill="#fff" /><circle cx="15" cy="33" r="2.500" fill="#fff" /><path d="M22 15h13M22 24h8M22 33h11" stroke-width="4" /></template>
      <template v-else-if="id === 'task-list'"><rect x="12" y="12" width="24" height="24" rx="5" fill="#fff" /><path d="m18 24.500 4.500 4.500 8-9.500" stroke-width="3.600" /></template>
      <template v-else-if="id === 'roadmap'"><path d="M13 34c10 0 2-20 12-20h10" /><circle cx="13" cy="34" r="3.500" fill="#1c1714" /><circle cx="35" cy="14" r="3.500" fill="#fff" /><circle cx="19.500" cy="24" r="3" fill="#fff" /></template>
      <template v-else-if="id === 'customer-notes'"><path d="M12 13h24v17H23l-6 6v-6h-5z" fill="#fff" /><path d="M18 19.500h12M18 24h7" /></template>
      <template v-else-if="id === 'image-maker'"><rect x="11" y="13" width="26" height="22" rx="3" fill="#fff" /><path d="m12 32 8-8 5 5 4-4 7 7v3H12z" fill="#1c1714" stroke="none" /><circle cx="29" cy="19.500" r="2.500" fill="#1c1714" stroke="none" /></template>
      <template v-else-if="id === 'page-camera'"><path d="M11 17h7l2.500-4h7l2.500 4h7v18H11z" fill="#fff" /><circle cx="24" cy="25.500" r="5" fill="#1c1714" /></template>
      <template v-else-if="id === 'contrast-check'"><circle cx="24" cy="24" r="12" fill="#fff" /><path d="M24 12a12 12 0 0 1 0 24z" fill="#1c1714" /></template>
      <template v-else-if="id === 'code-space'"><rect x="10" y="13" width="28" height="22" rx="4" fill="#1c1714" /><path d="m16.500 20 4 4-4 4M25 28h6" stroke="#fff" /></template>
      <template v-else-if="id === 'page-tester'"><rect x="11" y="12" width="26" height="20" rx="3" fill="#fff" /><path d="M11 18h26" /><path d="m23 23 13 5-5.500 2.500L28 36z" fill="#1c1714" stroke="#fff" stroke-width="1.500" /></template>
      <template v-else-if="id === 'error-reports'"><path d="M24 11.500 37 35H11z" fill="#fff" /><path d="M24 20v6.500" stroke-width="3.600" /><circle cx="24" cy="31" r="1" fill="#1c1714" /></template>
      <template v-else-if="id === 'server-watch'"><rect x="11" y="13" width="26" height="22" rx="4" fill="#fff" /><path d="M11 25h7l3-6 5 11 3-5h8" /></template>
      <template v-else-if="id === 'page-analytics'"><path d="M15 34v-8M24 34V21M33 34V13" stroke-width="6.500" /><path d="M24 34V21" stroke="#fff" stroke-width="6.500" /></template>
      <template v-else-if="id === 'video-cutter'"><rect x="10" y="14" width="28" height="20" rx="3" fill="#1c1714" /><path d="M15 14v20M33 14v20" stroke="#fff" stroke-dasharray="none" stroke-width="2" /><path d="M24 9.500v29" stroke="#fff" stroke-width="5" /><path d="M24 10v28" /></template>
      <template v-else-if="id === 'captions'"><rect x="10" y="13" width="28" height="22" rx="4" fill="#fff" /><path d="M16 24h5M26 24h6M16 29.500h9M30 29.500h2" stroke-width="3.200" /></template>
      <template v-else-if="id === 'newsletter'"><rect x="10" y="14" width="28" height="20" rx="3" fill="#fff" /><path d="m11 16 13 10 13-10" /></template>
      <template v-else-if="id === 'file-store'"><rect x="11" y="12" width="26" height="11" rx="2.500" fill="#fff" /><rect x="11" y="25" width="26" height="11" rx="2.500" fill="#1c1714" /><path d="M21 17.500h6" /><path d="M21 30.500h6" stroke="#fff" /></template>
      <template v-else><path d="M20 20h17v13h-4v4l-5-4h-8z" fill="#1c1714" /><path d="M11 11h18v14H20l-5 4.500V25h-4z" fill="#fff" /><path d="m16.500 21.500 3.500-7 3.500 7M18 19.500h4" stroke-width="2" /></template>
    </g>
  </svg>
</template>
