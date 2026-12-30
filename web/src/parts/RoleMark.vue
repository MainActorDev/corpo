<script setup lang="ts">
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'

// Square marks, drawn on a 20 unit grid with 2 unit lines and solid shapes, one colour.
// An agent that has no mark of its own gets its initials. The name always stands next to it as text.
const props = defineProps<{ name: string, class?: string }>()
const initials = computed(() => props.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0]!.toUpperCase()).join(''))
</script>

<template>
  <svg viewBox="0 0 20 20" :class="cn('size-5 shrink-0 text-foreground', props.class)" data-art="mark" :data-agent="name" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <rect x=".5" y=".5" width="19" height="19" rx="3" fill="hsl(var(--mark))" stroke="hsl(var(--mark-edge))" stroke-width="1" />
    <!-- Finds: a point in a ring -->
    <template v-if="name === 'Researcher'"><circle cx="10" cy="10" r="5" /><circle cx="10" cy="10" r="1.750" fill="currentColor" stroke="none" /></template>
    <!-- Orders: lines that get shorter -->
    <path v-else-if="name === 'Product Manager'" d="M4 6h12M4 10h8M4 14h4" />
    <!-- Composes: a disc against a square -->
    <template v-else-if="name === 'Designer'"><path d="M8 7V5h7v7h-2" /><circle cx="8" cy="12" r="3.750" fill="currentColor" stroke="none" /></template>
    <!-- Routes: one way in, two ways out -->
    <path v-else-if="name === 'Coordinator'" d="M4 10h5M16 5H9v10h7" />
    <text v-else x="10" y="13.3" text-anchor="middle" font-size="9" font-weight="600" fill="currentColor" stroke="none">{{ initials }}</text>
  </svg>
</template>
