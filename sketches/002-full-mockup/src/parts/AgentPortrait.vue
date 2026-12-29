<script setup lang="ts">
import type { AgentId } from '../state'
import { WaypointsIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed, useId } from 'vue'
import { lookOf, looks } from './looks'

// One drawing recipe for everyone: same head, shoulders, eyes and mouth. Hair, clothes and one prop differ.
// `agent` is an agent, or the name of a look for someone not hired yet.
const props = defineProps<{ agent: AgentId, bust?: boolean, class?: string }>()
const who = computed(() => lookOf(props.agent))
const look = computed(() => props.agent === 'coordinator' ? null : looks[who.value] ?? looks.custom!)
const round = useId()
</script>

<template>
  <span v-if="!look" :class="cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground', props.class)" aria-hidden="true">
    <WaypointsIcon class="size-1/2" />
  </span>
  <svg v-else viewBox="0 0 64 64" :class="cn('size-9 shrink-0', !bust && 'rounded-full', props.class)" data-art="portrait" :data-agent="who" aria-hidden="true">
    <defs v-if="!bust"><clipPath :id="round"><circle cx="32" cy="32" r="32" /></clipPath></defs>
    <g :clip-path="bust ? undefined : `url(#${round})`">
    <rect v-if="!bust" width="64" height="64" :fill="look.bg" />

    <!-- behind the head -->
    <path v-if="who === 'pm'" d="M17 27C17 15 23 9 32 9s15 6 15 18v15c0 3-2 5-5 5H22c-3 0-5-2-5-5z" fill="#46281f" />
    <template v-if="who === 'writer'">
      <circle cx="32" cy="8.500" r="6.500" fill="#1f1917" />
      <path d="M22 13 41.500 4.500" stroke="#2f7d5b" stroke-width="3.200" /><path d="m41 3 4.200-.2-3 3.200z" fill="#f3d2a4" /><path d="M22.500 11.300 19.500 14.200l3.900-.1z" fill="#d9583a" />
    </template>
    <path v-if="who === 'engineer'" d="M19 45c2-5 7-7 13-7s11 2 13 7l-3 8H22z" fill="#45338f" />

    <path v-if="who === 'custom'" d="M40 14c9 1 13 8 11 17-1 6-1 9 2 13-7 0-11-4-11-11z" fill="#d9a441" />
    <path v-if="who === 'support'" d="M16 31C15 16 22 7.500 32 7.500S49 16 48 31c-.3 7 2 12 5 17-6 4-12 5-21 5s-15-1-21-5c3-5 5.300-10 5-17z" fill="#8a2f5c" />

    <!-- shoulders and neck -->
    <path d="M8 64c0-11 7-17 17-18.500h14C49 47 56 53 56 64z" :fill="look.top" />
    <path d="M26.500 36h11v10c0 3-2.500 5-5.500 5s-5.500-2-5.500-5z" :fill="look.shade" />

    <!-- clothes -->
    <path v-if="who === 'researcher'" d="M24.500 45.500c2 4 4.500 5.500 7.500 5.500s5.500-1.500 7.500-5.500l3 1.200C40 52.500 36.500 55 32 55s-8-2.500-10.500-8.300z" fill="#0a443e" />
    <template v-if="who === 'pm'">
      <path d="M25.500 45.500 32 58l6.500-12.500z" fill="#fff" />
      <path d="M26.500 45 32 51.500 27.500 55 23.500 46zM37.500 45 32 51.500l4.500 3.500 4-9z" fill="#fff" stroke="#d9dbe8" stroke-width=".8" stroke-linejoin="round" />
    </template>
    <path v-if="who === 'designer'" d="M25 41.500h14V48c0 3-3 4.500-7 4.500S25 51 25 48z" fill="#35353f" />
    <template v-if="who === 'engineer'">
      <path d="M24.500 45.500C26 51 29 53 32 53s6-2 7.500-7.500l4 1.500C42 54 37 57.500 32 57.500S22 54 20.500 47z" fill="#45338f" />
      <path d="M28 56v6M36 56v6" stroke="#fff" stroke-width="1.600" stroke-linecap="round" />
    </template>
    <path v-if="who === 'writer'" d="M24 45.700c2 3.500 5 4.800 8 4.800s6-1.300 8-4.800l3.500 1.300c-1.500 5.500-6 8-11.500 8s-10-2.500-11.500-8z" fill="#d9583a" />

    <template v-if="who === 'video'"><path d="M25 45.500 32 53l7-7.500 3 1.200-10 11-10-11z" fill="#fff" /></template>
    <template v-if="who === 'analyst'"><path d="M25.500 45.500 32 56l6.500-10.500z" fill="#fff" /><path d="m30.300 51 1.700-2.200 1.700 2.200 1.300 13h-6z" fill="#e0a526" /></template>
    <path v-if="who === 'tester'" d="M24 45.700c2 3.500 5 5.300 8 5.300s6-1.800 8-5.300l3.500 1.300c-2 5-6 7.500-11.500 7.500S22.500 52 20.500 47z" fill="#ffd166" />
    <path v-if="who === 'support'" d="M19.500 40c3 7 7.500 9.500 12.500 9.500S41.500 47 44.500 40l5 7c-4 6-10 8.500-17.500 8.500S18.500 53 14.500 47z" fill="#a43d70" />
    <path v-if="who === 'custom'" d="M25 41.500h14V49c0 2.500-3 4-7 4s-7-1.500-7-4z" fill="#3c553e" />

    <!-- head -->
    <path d="M20.500 24.500c0-8 5-12.500 11.500-12.500s11.500 4.500 11.500 12.500v4C43.500 36 38 41 32 41s-11.500-5-11.500-12.500z" :fill="look.skin" />
    <template v-if="who !== 'pm'">
      <circle cx="20.500" cy="28" r="2.600" :fill="look.skin" /><circle cx="43.500" cy="28" r="2.600" :fill="look.skin" />
    </template>

    <!-- hair -->
    <path v-if="who === 'researcher'" d="M19.500 26c-3-2-3.500-6-1-8.500-1-4 2-7 5.500-7 2-3 6-3.800 8.500-2 3.500-1.800 7.500 0 8.500 3 3.500.5 5.500 4 4.500 7 2 2.500 1.500 6-1 7.500-.5-3.500-1.500-5.500-3-7-5 1-13 1-18.500-.500C21 20 19.800 22.500 19.500 26z" fill="#211a18" />
    <path v-if="who === 'pm'" d="M20 28c-1-12 4-17.500 12-17.500S45 16 44 28c-1.500-4-3.500-7-6-9-4 3.500-10 5-15 5-1.500 1-2.500 2.500-3 4z" fill="#5a3428" />
    <template v-if="who === 'designer'">
      <path d="M20 29c-1-5 0-9 2-11h20c2 2 3 6 2 11l-2-6.500H22z" fill="#a34a22" />
      <path d="M15.500 17.500C15 10.500 22 6.500 32 6.500c10.500 0 18.500 3.500 17.500 9-.6 3.500-6 4-17.500 4-10 0-16.200 1-16.500-2z" fill="#c2361f" />
      <path d="M21 19.300c3-1 7-1.300 11-1.300s8 .3 11 1.300l.4 2.400c-3.500-1-7.400-1.300-11.400-1.300s-7.900.3-11.400 1.300z" fill="#8f2413" />
      <path d="M32 7c.3-1.800 1-3 2.300-3.800" stroke="#c2361f" stroke-width="2.200" stroke-linecap="round" fill="none" />
    </template>
    <template v-if="who === 'engineer'">
      <path d="M20 26c-1.500-9 2-15.500 11-15.500 3 0 5 .8 6.500 2 4.500.5 7.500 5 6.500 13.500-1-3.500-2-5.500-3.500-7-5 1.500-11 .5-15-1.500-2.500 1.500-4.500 4.500-5.500 8.500z" fill="#2b2320" />
      <path d="M18.500 27.500C17 14 23 7.500 32 7.500s15 6.500 13.500 20" stroke="#fff" stroke-width="2.600" fill="none" />
      <rect x="15.500" y="24" width="6" height="10" rx="3" fill="#fff" /><rect x="42.500" y="24" width="6" height="10" rx="3" fill="#fff" />
    </template>
    <path v-if="who === 'writer'" d="M20 27c-1.500-10 3-15.500 12-15.500S45.500 17 44 27c-1-5-4.500-9-12-9s-11 4-12 9z" fill="#1f1917" />

    <template v-if="who === 'video'">
      <path d="M20 27c-1-3-.8-6 0-8h24c.8 2 1 5 0 8l-2-4.500H22z" fill="#3a2a22" />
      <path d="M19 20.500C19 12.500 24.500 8 32 8s13 4.500 13 12.500c-8-2-18-2-26 0z" fill="#1f3a68" />
      <path d="M18 21.300c9-2.600 19-2.600 28 0l.6 2.200c-9-2.600-20.200-2.600-29.200 0z" fill="#16294b" /><circle cx="32" cy="8" r="1.500" fill="#16294b" />
      <path d="M22.500 33c1 6 5 8.500 9.500 8.500s8.500-2.500 9.500-8.500c-2 2.500-4 3-5.500 2.600-2.500-1-5.500-1-8 0-1.500.4-3.500-.1-5.500-2.600z" fill="#3a2a22" />
    </template>
    <template v-if="who === 'analyst'">
      <path d="M19.500 28c-2-11 3-17.500 12.500-17.500S46.500 17 44.500 28c-.8-3.500-1.800-5.500-3-7-3-.2-7-1.500-10-4-2 2.500-6 4.200-9 4.200-1.500 1.800-2.400 4-3 6.800z" fill="#c6c9cf" />
      <path d="M26 33.300c2-1.800 4.500-1.800 6-.6 1.500-1.200 4-1.200 6 .6-2 1.600-4.500 1.500-6 .5-1.500 1-4 1.100-6-.5z" fill="#c6c9cf" />
    </template>
    <template v-if="who === 'tester'">
      <path d="M20.500 24 20 9.500c4-3 20-3 24 0L43.500 24c-1.500-3-3-4.500-4.500-5H25c-1.500.5-3 2-4.500 5z" fill="#1b1412" />
      <path d="M19 17.500h26v5.500c-8-2-18-2-26 0z" fill="#f2f4f7" /><rect x="22.500" y="16.500" width="19" height="6.500" rx="3.200" fill="#5cc3e6" stroke="#f2f4f7" stroke-width="1.600" />
    </template>
    <path v-if="who === 'support'" d="M20 29c-1-10 3.500-16 12-16s13 6 12 16c-1.500-7-5.500-10.500-12-10.500S21.500 22 20 29z" fill="#a43d70" />
    <path v-if="who === 'custom'" d="M19.800 27C17.500 15 24 9.500 32 9.500S46 15 44.200 27c-1-3-2.500-5-4.500-6.500-6 .5-11-1-14-3.500-1 3.500-3.500 6-5.900 10z" fill="#eab94d" />

    <!-- face -->
    <circle cx="27.500" cy="28.500" r="1.500" fill="#1c1714" /><circle cx="36.500" cy="28.500" r="1.500" fill="#1c1714" />
    <path v-if="who !== 'analyst'" d="M28.800 34.300c1.800 1.700 4.600 1.700 6.400 0" stroke="#1c1714" stroke-width="1.500" stroke-linecap="round" fill="none" />
    <path v-if="who === 'analyst'" d="M30 36.500c1.300.7 2.700.7 4 0" stroke="#1c1714" stroke-width="1.300" stroke-linecap="round" fill="none" />
    <g v-if="who === 'researcher'" fill="none" stroke="#fff" stroke-width="1.700">
      <circle cx="27" cy="28.500" r="4.200" /><circle cx="37" cy="28.500" r="4.200" /><path d="M31.200 28h1.600" />
    </g>
    </g>
  </svg>
</template>
