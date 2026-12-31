<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { Language } from './utils'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { highlightLine, splitLines } from './utils'

const props = defineProps<{ code: string, language: Language, class?: HTMLAttributes['class'], plain?: boolean }>()
const lines = computed(() => splitLines(props.code))
/** Numbers and tones need several elements for each line. With so much text the page would stand still, so it is drawn as one piece. */
const large = computed(() => props.plain || props.code.length > 200_000 || lines.value.length > 5000)
const rows = computed(() => large.value ? [] : lines.value.map((text, i) => ({ n: i + 1, tokens: highlightLine(text, props.language) })))
const tones = { plain: 'text-foreground/80', key: 'text-foreground font-medium', name: 'text-foreground', text: 'text-foreground/75', quiet: 'text-muted-foreground' }
</script>

<template>
  <div :class="cn('overflow-auto', props.class)" tabindex="0" role="region" aria-label="Code">
    <pre v-if="large" class="code whitespace-pre-wrap px-4 py-1.5 text-foreground/80 [overflow-wrap:anywhere]" data-plain>{{ code }}</pre>
    <pre v-else class="code w-max min-w-full py-1.5"><code class="block"><span v-for="r in rows" :key="r.n" class="flex pr-4"><span class="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground">{{ r.n }}</span><span class="whitespace-pre"><span v-for="(t, k) in r.tokens" :key="k" :class="tones[t.tone]">{{ t.text }}</span></span></span></code></pre>
  </div>
</template>
