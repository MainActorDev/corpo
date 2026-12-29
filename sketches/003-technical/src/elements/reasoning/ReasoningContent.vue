<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { CollapsibleContent } from '@repo/shadcn-vue/components/ui/collapsible'
import { cn } from '@repo/shadcn-vue/lib/utils'

const props = defineProps<{ class?: HTMLAttributes['class'], content: string }>()
</script>

<template>
  <CollapsibleContent :class="cn('space-y-2 text-[13px] text-muted-foreground leading-5 outline-none', props.class)">
    <p v-for="(p, i) in content.split(/\n+/)" :key="i">{{ p }}</p>
  </CollapsibleContent>
</template>
