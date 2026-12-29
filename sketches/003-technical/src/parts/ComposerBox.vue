<script setup lang="ts">
import type { AgentId } from '../state'
import { ArrowUpIcon, AtSignIcon, PaperclipIcon } from '@lucide/vue'
import { onClickOutside } from '@vueuse/core'
import { nextTick, ref, watch } from 'vue'
import { Attachment, AttachmentInfo, AttachmentPreview, AttachmentRemove, Attachments } from '../elements/attachments'
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputCommand,
  PromptInputCommandEmpty,
  PromptInputCommandGroup,
  PromptInputCommandInput,
  PromptInputCommandItem,
  PromptInputCommandList,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInput,
} from '../elements/prompt-input'
import { agents, team, ui } from '../state'
import RoleMark from './RoleMark.vue'

/** `slim` keeps the text and the buttons on one line. */
defineProps<{ placeholder: string, label?: string, slim?: boolean }>()

const { textInput, setTextInput, files, removeFile, openFileDialog } = usePromptInput()
const root = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)
const picking = ref(false)

watch(textInput, (now, before) => {
  if (now.length > before.length && /(?:^|\s)@$/.test(now))
    picking.value = true
})
watch(picking, async (open) => {
  if (!open)
    return
  await nextTick()
  picker.value?.querySelector('input')?.focus()
})
onClickOutside(picker, () => picking.value = false, { ignore: ['[data-mention]'] })

function close() {
  picking.value = false
  nextTick(() => root.value?.querySelector('textarea')?.focus())
}
function choose(id: AgentId) {
  const base = textInput.value.replace(/@$/, '')
  setTextInput(`${base}${base && !/\s$/.test(base) ? ' ' : ''}@${agents[id].name} `)
  close()
}
</script>

<template>
  <div ref="root" class="relative">
    <div v-if="picking" ref="picker" class="absolute bottom-full left-0 z-20 mb-2 w-80 max-w-full rounded-lg border bg-popover shadow-lg" data-picker @keydown.esc.stop.prevent="close">
      <PromptInputCommand>
        <PromptInputCommandInput placeholder="Find an agent" aria-label="Find an agent" />
        <PromptInputCommandList>
          <PromptInputCommandEmpty>No agent found</PromptInputCommandEmpty>
          <PromptInputCommandGroup>
            <PromptInputCommandItem v-for="id in team" :key="id" :value="id" @select="choose(id)">
              <RoleMark :agent="id" class="size-7" />
              <span>{{ agents[id].name }}</span>
              <span class="ml-auto text-muted-foreground text-xs">{{ agents[id].dept }}</span>
            </PromptInputCommandItem>
          </PromptInputCommandGroup>
        </PromptInputCommandList>
      </PromptInputCommand>
    </div>
    <PromptInput multiple :class="[slim && '[&_[data-slot=input-group]]:flex-row [&_[data-slot=input-group]]:items-end', '[&_[data-slot=input-group]]:rounded-md [&_[data-slot=input-group]]:bg-background [&_[data-slot=input-group]]:shadow-none dark:[&_[data-slot=input-group]]:bg-muted/40']">
      <Attachments v-if="files.length" variant="inline" class="w-full px-3 pt-3">
        <Attachment v-for="f in files" :key="f.id" :data="f" class="max-w-48 cursor-default" @remove="removeFile(f.id)"><AttachmentPreview /><AttachmentInfo /><AttachmentRemove /></Attachment>
      </Attachments>
      <PromptInputBody>
        <PromptInputTextarea class="min-h-9 px-3 pt-2 pb-0 text-sm max-md:min-h-11 max-md:pt-2.5 max-md:text-base" :placeholder="placeholder" :aria-label="label ?? placeholder" />
      </PromptInputBody>
      <PromptInputFooter :class="slim ? 'w-auto shrink-0 gap-0.5 p-1' : 'px-1.5 pb-1.5'">
        <PromptInputTools>
          <PromptInputButton aria-label="Attach a file" @click="openFileDialog"><PaperclipIcon class="size-4" /></PromptInputButton>
          <PromptInputButton data-mention aria-label="Mention an agent" :aria-expanded="picking" @click="picking = !picking"><AtSignIcon class="size-4" /></PromptInputButton>
          <span v-if="!ui.online" class="ml-1 font-normal text-xs">Sends when connected</span>
        </PromptInputTools>
        <PromptInputSubmit aria-label="Send" :variant="textInput.trim() || files.length ? 'default' : 'secondary'" :disabled="!textInput.trim() && !files.length"><ArrowUpIcon class="size-4" /></PromptInputSubmit>
      </PromptInputFooter>
    </PromptInput>
  </div>
</template>
