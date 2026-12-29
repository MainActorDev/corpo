<script setup lang="ts">
import type { AgentId } from '../state'
import { Message, MessageContent, MessageResponse } from '../elements/message'
import { agents, settings } from '../state'
import AgentPortrait from './AgentPortrait.vue'
import RichText from './RichText.vue'
import TypedText from './TypedText.vue'

defineProps<{ by: AgentId, time?: string, text?: string, stream?: boolean, quiet?: boolean }>()
</script>

<template>
  <Message from="assistant" class="max-w-full gap-3 md:gap-4">
    <AgentPortrait v-if="!quiet" :agent="by" class="size-10" />
    <span v-else class="w-10 shrink-0" />
    <MessageContent :class="settings.textSize === 'large' ? 'text-lg' : 'text-[0.9375rem]'" class="w-full flex-1 gap-1 overflow-visible">
      <p v-if="!quiet" class="flex items-baseline gap-2"><span class="font-semibold">{{ agents[by].name }}</span><span class="text-muted-foreground text-xs tabular-nums">{{ time }}</span></p>
      <MessageResponse v-if="text"><TypedText v-if="stream" :text="text" stream /><RichText v-else :text="text" /></MessageResponse>
      <slot />
    </MessageContent>
  </Message>
</template>
