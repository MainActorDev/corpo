<script setup lang="ts">
import type { Thread } from '../state'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { CheckIcon, CircleIcon, FileCodeIcon, FileTextIcon } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { LoaderIcon } from '../elements/loader'
import { briefText, formCode, stepsOf } from '../state'

/** The work itself while it is being made: the document, the code, or the steps. */
const props = defineProps<{ thread: Thread, class?: string }>()
const box = ref<HTMLElement | null>(null)
const steps = computed(() => stepsOf(props.thread))
const code = computed(() => formCode.slice(0, props.thread.typed).split('\n'))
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
const file = computed(() => props.thread.id === 'brief' ? { name: 'Page brief', icon: FileTextIcon } : props.thread.id === 'form' ? { name: 'SignupForm.vue', icon: FileCodeIcon } : null)
const follow = () => nextTick(() => box.value && (box.value.scrollTop = box.value.scrollHeight))
onMounted(follow)
watch(() => props.thread.typed, follow)
</script>

<template>
  <div :class="cn('@container flex h-60 flex-col overflow-hidden', props.class)" aria-hidden="true" data-live>
    <div v-if="file" class="flex h-9 shrink-0 items-center gap-2 border-b px-4 text-muted-foreground text-xs"><component :is="file.icon" class="size-3.5" />{{ file.name }}</div>
    <div ref="box" class="min-h-0 flex-1 overflow-hidden">
    <div v-if="thread.id === 'brief'" class="flex min-h-full flex-col justify-end px-6 py-5">
      <template v-for="([h, t], i) in doc" :key="h">
        <p class="mt-4 font-semibold text-sm first:mt-0">{{ h }}</p>
        <p class="mt-1 text-muted-foreground text-sm leading-relaxed">{{ t }}<span v-if="i === doc.length - 1" class="caret" /></p>
      </template>
    </div>
    <div v-else-if="thread.id === 'form'" class="flex min-h-full flex-col justify-end py-4 pr-4 font-mono text-[0.8125rem] leading-6 @max-md:text-[0.6875rem] @max-md:leading-5">
      <p v-for="(line, i) in code" :key="i" class="flex"><span class="w-11 shrink-0 select-none pr-4 @max-md:w-8 @max-md:pr-2.5 text-right text-muted-foreground/60 tabular-nums">{{ i + 1 }}</span><span class="whitespace-pre">{{ line }}<span v-if="i === code.length - 1" class="caret" /></span></p>
    </div>
    <ul v-else-if="steps" class="flex min-h-full flex-col justify-center gap-3 px-6 py-5 text-sm">
      <li v-for="(line, i) in steps.lines" :key="line" :class="['flex items-center gap-3', i === steps.at ? 'font-medium' : 'text-muted-foreground']">
        <CheckIcon v-if="i < steps.at" class="size-4 text-green-600 dark:text-green-400" /><span v-else-if="i === steps.at" class="inline-flex animate-spin"><LoaderIcon /></span><CircleIcon v-else class="size-4 opacity-40" />{{ line }}
      </li>
    </ul>
    </div>
  </div>
</template>

<style scoped>
.caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: text-bottom; background: currentColor; animation: blink 1s steps(2) infinite; }
@keyframes blink { 50% { opacity: 0; } }
</style>
