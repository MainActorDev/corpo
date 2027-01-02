<script setup lang="ts">
import type { CataloguePlugin } from '../../../../server/src/api-types.ts'
import { MessageCircleQuestionIcon } from '@lucide/vue'
import { computed } from 'vue'
import { ahead, past } from '../../state/format'

/** What the owner must know about a plugin from a file before he installs it. It stands above the button. */
const props = defineProps<{ plugin: CataloguePlugin }>()
const WAITS_MS = 7 * 86_400_000
const who = computed(() => `${props.plugin.publisher ? `It says it is from ${props.plugin.publisher}, but anybody can write that.` : 'It does not say who made it.'}${props.plugin.installed ? ' Corpo cannot know whether it is from the same maker as the one you have.' : ''}`)
/** What can go wrong, and only what this one can do. */
const risk = computed(() => {
  const { skills, page, ownTools } = props.plugin
  const tools = ownTools.length ? ' Its tools get what an agent gives them, and what they answer can be wrong or hostile.' : ''
  return (skills.length && page ? 'An agent follows the text of a skill, and the page sees what you allow here.' : skills.length ? 'An agent follows the text of a skill, so read it first.' : page ? 'Its page sees what you allow here.' : '') + tools
})
</script>

<template>
  <section class="flex items-start gap-3 border-b bg-ask/[0.06] px-4 py-3 text-[13px] leading-5" data-nobody-checked>
    <MessageCircleQuestionIcon class="mt-0.5 size-4 shrink-0 text-ask" aria-hidden="true" />
    <div class="max-w-3xl flex-1 [overflow-wrap:anywhere]">
      <h3 tabindex="-1" class="font-semibold text-sm outline-none">Nobody checked this plugin</h3>
      <p>{{ who }} {{ risk }}</p>
      <p class="text-muted-foreground" data-waits-since>From <span class="data">{{ plugin.fileName }}</span>, waiting since {{ past(plugin.waitingSince!) }}. After 7 days, {{ ahead(plugin.waitingSince! + WAITS_MS) }}, it is thrown away.</p>
    </div>
  </section>
</template>
