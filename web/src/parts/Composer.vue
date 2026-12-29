<script setup lang="ts">
import type { PostAnswer } from '../../../server/src/api-types.ts'
import { AlertCircleIcon, ArrowUpIcon } from '@lucide/vue'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@repo/shadcn-vue/components/ui/input-group'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { changed } from '../state/live'
import { useSending, useTyped } from '../state/sending'

/** `slim` keeps the text and the button on one line. `url` is where the message goes and also where it shows up. */
const props = defineProps<{ url: string, shows: string[], placeholder: string, label?: string, slim?: boolean }>()
const text = useTyped(() => props.url)
const { busy, problem, send } = useSending(() => props.url)
const empty = computed(() => !text.value.trim())

async function submit() {
  const typed = text.value
  if (!typed.trim())
    return
  const answer = await send<PostAnswer>(props.url, { text: typed.trim() })
  if (!answer)
    return
  if (text.value === typed)
    text.value = ''
  changed(props.shows, answer.asOf)
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing)
    return
  e.preventDefault()
  void submit()
}
</script>

<template>
  <form :class="['w-full', slim && '[&_[data-slot=input-group]]:flex-row [&_[data-slot=input-group]]:items-end', '[&_[data-slot=input-group]]:rounded-md [&_[data-slot=input-group]]:bg-background [&_[data-slot=input-group]]:shadow-none dark:[&_[data-slot=input-group]]:bg-muted/40']" data-composer @submit.prevent="submit">
    <InputGroup class="overflow-hidden">
      <InputGroupTextarea v-model="text" name="message" maxlength="20000" class="field-sizing-content max-h-48 min-h-9 px-3 pt-2 pb-0 text-sm max-md:min-h-11 max-md:pt-2.5 max-md:text-base" :placeholder="placeholder" :aria-label="label ?? placeholder" @keydown="onKey" />
      <InputGroupAddon align="block-end" :class="['justify-end gap-1', slim ? 'w-auto shrink-0 p-1' : 'px-1.5 pb-1.5']">
        <InputGroupButton type="submit" size="icon-sm" aria-label="Send" :variant="empty ? 'secondary' : 'default'" :disabled="empty || busy"><ArrowUpIcon class="size-4" /></InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
    <p v-if="problem" role="alert" class="mt-1.5 flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" /><span class="flex-1">{{ problem.message }} Your text is still here.</span><Button type="submit" size="sm" variant="outline" class="text-foreground" :disabled="empty || busy">Try again</Button></p>
    <slot />
  </form>
</template>
