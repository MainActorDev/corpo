<script setup lang="ts">
import type { PromptInputMessage } from '../elements/prompt-input'
import type { ThreadId } from './story'
import { PromptInputProvider } from '../elements/prompt-input'
import ComposerBox from './ComposerBox.vue'
import { send } from './story'

const props = defineProps<{ thread: ThreadId | null, placeholder: string }>()

function onSubmit(m: PromptInputMessage) {
  send(m.text, props.thread)
}
</script>

<template>
  <PromptInputProvider @submit="onSubmit">
    <ComposerBox :placeholder="placeholder" />
  </PromptInputProvider>
</template>
