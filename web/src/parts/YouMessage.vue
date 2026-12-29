<script setup lang="ts">
import type { PostInfo } from '../../../server/src/api-types.ts'
import { CheckIcon, ClockIcon, EyeOffIcon } from '@lucide/vue'
import { Message, MessageContent } from '../elements/message'

/** What the owner wrote. In a thread it says whether the agent has read it. In the project chat it says when nobody will. */
defineProps<{ post: PostInfo, inThread?: boolean }>()
</script>

<template>
  <Message from="user" class="flex-col items-end gap-1.5" data-post-by="owner">
    <MessageContent class="group-[.is-user]:rounded-md group-[.is-user]:px-3 group-[.is-user]:py-1.5"><span class="whitespace-pre-wrap break-words" data-chat-text>{{ post.text }}</span></MessageContent>
    <span v-if="inThread" class="flex items-center gap-1.5 text-muted-foreground text-xs" data-delivery>
      <template v-if="post.delivery === 'waiting'"><ClockIcon class="size-3.5" />The agent reads it after its current step</template>
      <template v-else-if="post.delivery === 'delivered'"><CheckIcon class="size-3.5 text-ok" />Delivered</template>
      <template v-else>Not read, because the task had ended</template>
    </span>
    <span v-else-if="post.delivery === 'none'" class="flex items-center gap-1.5 text-muted-foreground text-xs" data-unread><EyeOffIcon class="size-3.5" />Nobody reads this message. It is only saved.</span>
  </Message>
</template>
