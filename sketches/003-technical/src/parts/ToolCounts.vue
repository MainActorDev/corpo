<script setup lang="ts">
import type { ToolGroup } from '../state'
import { permissions } from './permissions'

/** How many tools run freely, ask, or are off. */
defineProps<{ groups: ToolGroup[], short?: boolean }>()
</script>

<template>
  <span class="data flex gap-3 text-muted-foreground"><span v-for="p in permissions" :key="p.id" class="flex items-center gap-1" :title="`${p.word}: ${p.says.toLowerCase()}`"><component :is="p.icon" :class="['size-3', p.tint]" />{{ groups.flatMap(g => g.tools).filter(t => t.permission === p.id).length }} <span :class="short && 'sr-only'">{{ p.id }}</span></span></span>
</template>
