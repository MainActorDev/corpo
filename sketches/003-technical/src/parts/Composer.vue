<script setup lang="ts">
import type { PromptInputMessage } from '../elements/prompt-input'
import type { ThreadId } from '../state'
import { PromptInputProvider } from '../elements/prompt-input'
import { send } from '../state'
import ComposerBox from './ComposerBox.vue'

const props = defineProps<{ project: string, thread?: ThreadId, placeholder: string, label?: string, slim?: boolean }>()

function onSubmit(m: PromptInputMessage) {
  send(m.text, m.files.map((f, i) => ({ id: `${Date.now()}-${i}`, name: f.filename ?? 'File', type: f.mediaType, url: f.url })), props.project, props.thread)
}
</script>

<template>
  <PromptInputProvider @submit="onSubmit">
    <ComposerBox :placeholder="placeholder" :label="label" :slim="slim" />
  </PromptInputProvider>
</template>
