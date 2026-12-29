<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { Language } from './utils'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { highlightLine, splitLines } from './utils'

const props = defineProps<{ code: string, language: Language, class?: HTMLAttributes['class'] }>()
const rows = computed(() => splitLines(props.code).map((text, i) => ({ n: i + 1, tokens: highlightLine(text, props.language) })))
const tones = { plain: 'text-foreground/80', key: 'text-foreground font-medium', name: 'text-foreground', text: 'text-foreground/75', quiet: 'text-muted-foreground' }
</script>

<template>
  <div :class="cn('overflow-auto', props.class)" tabindex="0" role="region" aria-label="Code">
    <pre class="code w-max min-w-full py-1.5"><code class="block"><span v-for="r in rows" :key="r.n" class="flex pr-4"><span class="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground">{{ r.n }}</span><span class="whitespace-pre"><span v-for="(t, k) in r.tokens" :key="k" :class="tones[t.tone]">{{ t.text }}</span></span></span></code></pre>
  </div>
</template>
