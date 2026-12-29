<script setup lang="ts">
import type { AgentId } from '../state'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { lookOf } from './looks'

// One set of square marks, drawn on a 20 unit grid with 2 unit lines and solid shapes, one colour.
// `agent` is an agent, or the name of a role for someone not hired yet. `bare` leaves out the square.
const props = defineProps<{ agent: AgentId, bare?: boolean, class?: string }>()
const known = ['coordinator', 'researcher', 'pm', 'designer', 'engineer', 'writer', 'video', 'analyst', 'tester', 'support']
const who = computed(() => known.includes(lookOf(props.agent)) ? lookOf(props.agent) : 'custom')
</script>

<template>
  <svg viewBox="0 0 20 20" :class="cn('size-5 shrink-0 text-foreground', props.class)" data-art="mark" :data-agent="who" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <rect v-if="!bare" x=".5" y=".5" width="19" height="19" rx="3" fill="hsl(var(--mark))" stroke="hsl(var(--mark-edge))" stroke-width="1" />
    <!-- Finds: a point in a ring -->
    <template v-if="who === 'researcher'"><circle cx="10" cy="10" r="5" /><circle cx="10" cy="10" r="1.750" fill="currentColor" stroke="none" /></template>
    <!-- Orders: lines that get shorter -->
    <path v-else-if="who === 'pm'" d="M4 6h12M4 10h8M4 14h4" />
    <!-- Composes: a disc against a square -->
    <template v-else-if="who === 'designer'"><path d="M8 7V5h7v7h-2" /><circle cx="8" cy="12" r="3.750" fill="currentColor" stroke="none" /></template>
    <!-- Builds: angle brackets -->
    <path v-else-if="who === 'engineer'" d="M8 5l-4 5 4 5M12 5l4 5-4 5" stroke-linejoin="miter" />
    <!-- Writes: a text cursor -->
    <path v-else-if="who === 'writer'" d="M10 4v12M6 4h8M6 16h8" />
    <!-- Routes: one way in, two ways out -->
    <path v-else-if="who === 'coordinator'" d="M4 10h5M16 5H9v10h7" />
    <path v-else-if="who === 'video'" d="M6 4l10 6-10 6z" fill="currentColor" stroke="none" />
    <path v-else-if="who === 'analyst'" d="M5 16v-5M10 16V4M15 16V8" />
    <path v-else-if="who === 'tester'" d="M4 10l4 4 8-8" />
    <path v-else-if="who === 'support'" d="M5 5h10v7H9l-4 4z" />
    <path v-else d="M10 4l6 6-6 6-6-6z" />
  </svg>
</template>
