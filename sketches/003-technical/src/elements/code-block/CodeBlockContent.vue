<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { Language, Row } from './utils'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import { highlightLine, splitLines } from './utils'

const props = withDefaults(defineProps<{ code: string, language: Language, rows?: Row[], showLineNumbers?: boolean, class?: HTMLAttributes['class'] }>(), { showLineNumbers: true })
const rows = computed(() => (props.rows ?? splitLines(props.code).map((text, i): Row => ({ kind: 'same', n: i + 1, text }))).map(r => ({ ...r, tokens: highlightLine(r.text, props.language) })))
const tones = { plain: 'text-foreground/80', key: 'text-foreground font-medium', name: 'text-foreground', text: 'text-foreground/75', quiet: 'text-muted-foreground' }
const sign = { same: ' ', add: '+', del: '-', gap: ' ' }
</script>

<template>
  <div :class="cn('overflow-auto', props.class)" tabindex="0" role="region" aria-label="Code">
    <pre class="code w-max min-w-full py-1.5"><code class="block"><span v-for="(r, i) in rows" :key="i" :class="['flex pr-4', r.kind === 'add' && 'bg-ok/12', r.kind === 'del' && 'bg-bad/12']"><span v-if="showLineNumbers" class="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground">{{ r.n }}</span><span v-if="props.rows" :class="['w-4 shrink-0 select-none', r.kind === 'add' ? 'text-ok' : 'text-bad']">{{ sign[r.kind] }}</span><span class="whitespace-pre"><span v-for="(t, k) in r.tokens" :key="k" :class="tones[t.tone]">{{ t.text }}</span></span></span></code></pre>
  </div>
</template>
