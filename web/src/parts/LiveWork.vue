<script setup lang="ts">
import type { Placed } from '../state/steps'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { span } from '../state/format'
import { LoaderIcon } from '../elements/loader'
import { stepIcon, stepText } from './run/icons'

/** The newest steps of a run while it works. A picture for the eye: the thread has them all as text. */
const props = defineProps<{ steps: Placed[], class?: string }>()
const shown = computed(() => props.steps.slice(-8))
</script>

<template>
  <div :class="cn('@container flex h-60 flex-col overflow-hidden', props.class)" aria-hidden="true" data-live>
    <ul class="data flex min-h-full flex-1 flex-col justify-end py-2">
      <li v-for="{ step: s, at } in shown" :key="s.id" class="flex min-h-6 items-center gap-2.5 px-3"><span class="w-9 shrink-0 text-right text-muted-foreground">{{ span(at) }}</span><span v-if="s.state === 'running'" class="inline-flex shrink-0 animate-spin"><LoaderIcon :size="14" /></span><component :is="stepIcon(s)" v-else class="size-3.5 shrink-0 text-muted-foreground" /><span :class="['truncate', s.kind === 'model' && 'text-muted-foreground']">{{ s.kind === 'tool' ? `${s.tool} ${s.target ?? ''}` : stepText(s) }}</span></li>
    </ul>
  </div>
</template>
