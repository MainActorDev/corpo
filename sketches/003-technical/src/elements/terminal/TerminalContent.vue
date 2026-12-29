<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed, nextTick, ref, watch } from 'vue'
import { ansi } from './ansi'
import { useTerminalContext } from './context'

const props = defineProps<{ class?: HTMLAttributes['class'], command?: string }>()
const { output, isStreaming, autoScroll } = useTerminalContext('TerminalContent')
const box = ref<HTMLDivElement | null>(null)
const rows = computed(() => output.value ? output.value.replace(/\n$/, '').split('\n').map(ansi) : [])
watch([output, autoScroll], () => autoScroll.value && nextTick(() => box.value && (box.value.scrollTop = box.value.scrollHeight)), { immediate: true })
</script>

<template>
  <div ref="box" :class="cn('max-h-72 overflow-auto px-3 py-2', props.class)" tabindex="0" role="region" aria-label="Terminal output" v-bind="$attrs">
    <pre class="code w-max min-w-full"><span v-if="command" class="block"><span class="select-none text-muted-foreground">$ </span>{{ command }}</span><span v-for="(row, i) in rows" :key="i" class="block min-h-5 text-foreground/85"><span v-for="(s, k) in row" :key="k" :class="s.class">{{ s.text }}</span></span><span v-if="isStreaming" class="block h-5"><span class="inline-block h-3.5 w-[7px] translate-y-[3px] bg-foreground/70" /></span></pre>
  </div>
</template>
