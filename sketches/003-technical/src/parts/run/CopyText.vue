<script setup lang="ts">
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { useCopy } from './copy'

/** An ID, path or command that copies itself. `icon` shows only the button. */
defineProps<{ text: string, what: string, icon?: boolean }>()
const { copied, copy } = useCopy()
</script>

<template>
  <button type="button" :aria-label="copied ? 'Copied' : `Copy ${what}`" :data-copy="text" :class="['data tap group/copy inline-flex shrink-0 items-center gap-1.5 rounded-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', icon ? 'size-7 justify-center text-muted-foreground hover:bg-accent hover:text-foreground max-md:size-11' : 'hover:text-foreground max-md:min-w-11']" @click.stop="copy(text)">
    <template v-if="!icon">{{ text }}</template>
    <CheckIcon v-if="copied" class="size-3 text-ok" /><CopyIcon v-else :class="['size-3', icon ? 'size-3.5' : 'opacity-50 group-hover/copy:opacity-100']" />
  </button>
</template>
