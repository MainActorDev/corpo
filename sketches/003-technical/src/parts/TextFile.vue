<script setup lang="ts">
import { computed } from 'vue'
import { CodeBlock, CodeBlockFilename, CodeBlockHeader } from '../elements/code-block'
import { languageOf } from '../elements/code-block/utils'
import { lines } from '../state'
import CopyText from './run/CopyText.vue'

/** A file shown as text, with line numbers. Long lines wrap. */
const props = defineProps<{ path: string, text: string, class?: string }>()
const language = computed(() => props.path.endsWith('.yaml') ? 'md' : languageOf(props.path))
</script>

<template>
  <CodeBlock :code="text" :language="language" :class="['[&_.whitespace-pre]:whitespace-pre-wrap [&_pre]:w-full', props.class]">
    <CodeBlockHeader class="min-h-8 border-b bg-transparent py-0 pr-1"><CodeBlockFilename class="data truncate text-foreground">{{ path }}</CodeBlockFilename><span class="data flex shrink-0 items-center gap-1">{{ lines(text).length }} lines<CopyText icon :text="text" what="the file" /></span></CodeBlockHeader>
    <slot />
  </CodeBlock>
</template>
