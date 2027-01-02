<script setup lang="ts">
import { ChevronDownIcon } from '@lucide/vue'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { plain } from '../state/plugin-tools'
import TextFile from './TextFile.vue'

/** What the program of a plugin wrote, folded, and only ever as text. */
defineProps<{ log: string }>()
</script>

<template>
  <p v-if="!log.trim()" class="text-muted-foreground" data-no-log>The program wrote no notes.</p>
  <Collapsible v-else v-slot="{ open }">
    <CollapsibleTrigger class="tap flex min-h-8 items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" data-show-log><ChevronDownIcon :class="['size-3.5 text-muted-foreground', !open && '-rotate-90']" />What the program wrote</CollapsibleTrigger>
    <CollapsibleContent class="pt-1" data-log><p class="mb-2 text-muted-foreground">This text is from the plugin. It can be wrong, and it can be written to mislead you.</p><TextFile path="Text from the plugin" language="md" :text="plain(log)" content-class="max-h-80" /></CollapsibleContent>
  </Collapsible>
</template>
