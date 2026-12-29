<script setup lang="ts">
import type { FileRef } from '../state'
import { ClockIcon } from '@lucide/vue'
import { Attachment, AttachmentInfo, AttachmentPreview, Attachments } from '../elements/attachments'
import { Message, MessageContent } from '../elements/message'
import RichText from './RichText.vue'

defineProps<{ text: string, files?: FileRef[], time?: string, pending?: boolean }>()
</script>

<template>
  <Message from="user" class="flex-col items-end gap-1.5">
    <Attachments v-if="files?.length" class="justify-end">
      <Attachment v-for="f in files" :key="f.id" :data="{ id: f.id, type: 'file', url: f.url, mediaType: f.type, filename: f.name }" class="ring-1 ring-border" :title="f.name"><AttachmentPreview /><AttachmentInfo /></Attachment>
    </Attachments>
    <MessageContent v-if="text" class="group-[.is-user]:rounded-md group-[.is-user]:px-3 group-[.is-user]:py-1.5"><RichText :text="text" /></MessageContent>
    <span v-if="pending" class="flex items-center gap-1.5 text-muted-foreground text-xs"><ClockIcon class="size-3.5" />Waiting to send</span>
  </Message>
</template>
