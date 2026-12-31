<script setup lang="ts">
import type { Language } from '../elements/code-block/utils'
import { CodeBlock, CodeBlockFilename, CodeBlockHeader } from '../elements/code-block'
import { languageOf } from '../elements/code-block/utils'
import { lines } from '../state/format'
import CopyText from './run/CopyText.vue'

/** Text with line numbers. Long lines wrap. Nothing in it is ever run or drawn. `plain` leaves the numbers out, for a page with very many lines. */
const props = defineProps<{ path: string, text: string, language?: Language, class?: string, contentClass?: string, plain?: boolean }>()
</script>

<template>
  <CodeBlock :code="text" :language="language ?? languageOf(path)" :content-class="contentClass" :plain="plain" :class="['[&_.whitespace-pre]:whitespace-pre-wrap [&_.whitespace-pre]:[overflow-wrap:anywhere] [&_pre]:w-full', props.class]">
    <CodeBlockHeader class="min-h-8 border-b bg-transparent py-0 pr-1"><CodeBlockFilename class="data truncate text-foreground">{{ path }}</CodeBlockFilename><span class="data flex shrink-0 items-center gap-1">{{ lines(text).length }} {{ lines(text).length === 1 ? 'line' : 'lines' }}<CopyText icon :text="text" :what="path" /></span></CodeBlockHeader>
    <slot />
  </CodeBlock>
</template>
