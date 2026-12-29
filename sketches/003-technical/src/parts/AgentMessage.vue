<script setup lang="ts">
import type { AgentId } from '../state'
import { Message, MessageContent, MessageResponse } from '../elements/message'
import { agents, settings } from '../state'
import RoleMark from './RoleMark.vue'
import RichText from './RichText.vue'
import TypedText from './TypedText.vue'

defineProps<{ by: AgentId, time?: string, text?: string, stream?: boolean, quiet?: boolean }>()
</script>

<template>
  <Message from="assistant" class="max-w-full gap-2.5">
    <RoleMark v-if="!quiet" :agent="by" class="size-6" />
    <span v-else class="w-6 shrink-0" />
    <MessageContent :class="settings.textSize === 'large' ? 'text-lg' : 'text-sm'" class="w-full flex-1 gap-1 overflow-visible leading-5">
      <p v-if="!quiet" class="flex h-6 items-center gap-2"><span class="font-semibold text-[13px]">{{ agents[by].name }}</span><span class="data text-muted-foreground">{{ time }}</span></p>
      <MessageResponse v-if="text"><TypedText v-if="stream" :text="text" stream /><RichText v-else :text="text" /></MessageResponse>
      <slot />
    </MessageContent>
  </Message>
</template>
