<script setup lang="ts">
import type { AgentId } from './story'
import { AtSignIcon } from '@lucide/vue'
import { onClickOutside } from '@vueuse/core'
import { nextTick, ref, watch } from 'vue'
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
import AgentAvatar from './AgentAvatar.vue'
import { agents } from './story'

defineProps<{ placeholder: string }>()

const { textInput, setTextInput } = usePromptInput()
const root = ref<HTMLElement | null>(null)
const picker = ref<HTMLElement | null>(null)
const picking = ref(false)
const choices: AgentId[] = ['researcher', 'pm', 'designer']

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
    <div v-if="picking" ref="picker" class="absolute bottom-full left-0 z-20 mb-2 w-72 max-w-full rounded-md border bg-popover shadow-md" @keydown.esc.stop.prevent="close">
      <PromptInputCommand>
        <PromptInputCommandInput placeholder="Find an agent" aria-label="Find an agent" />
        <PromptInputCommandList>
          <PromptInputCommandEmpty>No agent found</PromptInputCommandEmpty>
          <PromptInputCommandGroup>
            <PromptInputCommandItem v-for="id in choices" :key="id" :value="id" @select="choose(id)">
              <AgentAvatar :agent="id" class="size-6" />
              <span>{{ agents[id].name }}</span>
              <span class="ml-auto text-muted-foreground text-xs">{{ agents[id].dept }}</span>
            </PromptInputCommandItem>
          </PromptInputCommandGroup>
        </PromptInputCommandList>
      </PromptInputCommand>
    </div>
    <PromptInput>
      <PromptInputBody>
        <PromptInputTextarea class="min-h-11 pb-1" :placeholder="placeholder" :aria-label="placeholder" />
      </PromptInputBody>
      <PromptInputFooter class="pb-2">
        <PromptInputTools>
          <PromptInputButton data-mention aria-label="Mention an agent" :aria-expanded="picking" @click="picking = !picking">
            <AtSignIcon class="size-4" />
          </PromptInputButton>
        </PromptInputTools>
        <PromptInputSubmit aria-label="Send" :disabled="!textInput.trim()" />
      </PromptInputFooter>
    </PromptInput>
  </div>
</template>
