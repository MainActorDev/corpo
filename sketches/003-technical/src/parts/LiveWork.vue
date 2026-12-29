<script setup lang="ts">
import type { Thread } from '../state'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { FileTextIcon, TerminalIcon } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { LoaderIcon } from '../elements/loader'
import { ansi } from '../elements/terminal/ansi'
import { briefText, liveOutput, run, span, stepsFor } from '../state'
import { stepIcon } from './run/icons'

/** The work itself while it is being made: the document, the code, or the steps. */
const props = defineProps<{ thread: Thread, class?: string }>()
const box = ref<HTMLElement | null>(null)
const steps = computed(() => stepsFor(props.thread.id).slice(-8))
const code = computed(() => liveOutput(run.tested).split('\n').slice(-16).map(ansi))
const doc = computed(() => {
  let left = props.thread.typed
  return briefText.flatMap(([h, t]) => {
    if (left <= 0)
      return []
    const row = [h, t.slice(0, left)] as const
    left -= t.length
    return [row]
  })
})
const brief = computed(() => ['# Page brief', ...doc.value.flatMap(([h, t]) => ['', `## ${h}`, t])])
const file = computed(() => props.thread.id === 'brief' ? { name: 'docs/brief.md', icon: FileTextIcon } : props.thread.id === 'form' ? { name: 'pnpm playwright test --repeat-each=100', icon: TerminalIcon } : null)
const follow = () => nextTick(() => box.value && (box.value.scrollTop = box.value.scrollHeight))
onMounted(follow)
watch([() => props.thread.typed, () => run.tested], follow)
</script>

<template>
  <div :class="cn('@container flex h-60 flex-col overflow-hidden', props.class)" aria-hidden="true" data-live>
    <div v-if="file" class="data flex h-8 shrink-0 items-center gap-2 border-b px-3 text-muted-foreground"><component :is="file.icon" class="size-3.5" />{{ file.name }}</div>
    <div ref="box" class="min-h-0 flex-1 overflow-hidden">
    <div v-if="thread.id === 'brief'" class="code flex min-h-full flex-col justify-end py-2 pr-4">
      <p v-for="(l, i) in brief" :key="i" class="flex"><span class="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground">{{ i + 1 }}</span><span :class="['min-h-5 flex-1 whitespace-pre-wrap', l.startsWith('#') ? 'font-medium' : 'text-foreground/80']">{{ l }}<span v-if="i === brief.length - 1" class="caret" /></span></p>
    </div>
    <div v-else-if="thread.id === 'form'" class="code flex min-h-full flex-col justify-end px-3 py-2">
      <p v-for="(line, i) in code" :key="i" class="truncate whitespace-pre"><span v-for="(t, k) in line" :key="k" :class="t.class">{{ t.text }}</span></p>
    </div>
    <ul v-else class="data flex min-h-full flex-col justify-end py-2">
      <li v-for="s in steps" :key="s.id" class="flex min-h-6 items-center gap-2.5 px-3"><span class="w-9 shrink-0 text-right text-muted-foreground">{{ span(s.at) }}</span><span v-if="s.state === 'running'" class="inline-flex shrink-0 animate-spin"><LoaderIcon :size="14" /></span><component :is="stepIcon(s)" v-else class="size-3.5 shrink-0 text-muted-foreground" /><span :class="['truncate', s.kind === 'think' && 'text-muted-foreground']">{{ s.arg }}</span></li>
    </ul>
    </div>
  </div>
</template>

<style scoped>
.caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: text-bottom; background: currentColor; animation: blink 1s steps(2) infinite; }
@keyframes blink { 50% { opacity: 0; } }
</style>
