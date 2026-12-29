<script setup lang="ts">
import { computed } from 'vue'
import { CodeBlock, CodeBlockHeader, CodeBlockFilename } from '../../elements/code-block'
import { diffRows, languageOf } from '../../elements/code-block/utils'
import CopyText from './CopyText.vue'

/** A change to one file, with the count taken from the lines shown. */
const props = defineProps<{ path: string, before: string, after: string, class?: string }>()
const rows = computed(() => diffRows(props.before, props.after))
const n = (kind: string) => rows.value.filter(r => r.kind === kind).length
</script>

<template>
  <CodeBlock :code="after" :rows="rows" :language="languageOf(path)" :class="props.class" content-class="max-h-80">
    <CodeBlockHeader class="min-h-8 border-b bg-transparent py-0 pr-1"><CodeBlockFilename class="data truncate text-foreground">{{ path }}</CodeBlockFilename><span class="data flex shrink-0 items-center gap-2"><span class="text-ok">+{{ n('add') }}</span><span :class="n('del') ? 'text-bad' : ''">-{{ n('del') }}</span><CopyText icon :text="path" what="the path" /></span></CodeBlockHeader>
  </CodeBlock>
</template>
