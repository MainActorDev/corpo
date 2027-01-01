<script setup lang="ts">
import { Message, MessageContent, MessageResponse } from '../elements/message'
import RoleMark from './RoleMark.vue'

defineProps<{ name: string, time?: string, text?: string }>()
</script>

<template>
  <Message from="assistant" class="max-w-full gap-2.5">
    <RoleMark :name="name" class="size-6" />
    <MessageContent class="w-full flex-1 gap-1 overflow-visible text-sm leading-5">
      <p class="flex h-6 items-center gap-2"><span class="truncate font-semibold text-[13px]">{{ name }}</span><span class="data shrink-0 text-muted-foreground">{{ time }}</span></p>
      <MessageResponse v-if="text"><span class="whitespace-pre-wrap break-words" data-chat-text>{{ text }}</span></MessageResponse>
      <slot />
    </MessageContent>
  </Message>
</template>
