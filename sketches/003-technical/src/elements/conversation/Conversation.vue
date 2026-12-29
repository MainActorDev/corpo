<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { STICK_KEY } from '../../shims/stick-to-bottom'

interface Props {
  ariaLabel?: string
  class?: HTMLAttributes['class']
  initial?: 'top' | 'bottom'
}

const props = withDefaults(defineProps<Props>(), {
  ariaLabel: 'Conversation',
  initial: 'bottom',
})

const box = ref<HTMLElement | null>(null)
const inner = ref<HTMLElement | null>(null)
const isAtBottom = ref(true)
/** Width of the scrollbar, so a composer below can line up with the messages. */
const gutter = ref(0)

function measure() {
  const el = box.value
  if (!el)
    return
  isAtBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  gutter.value = el.offsetWidth - el.clientWidth
}
function scrollToBottom() {
  box.value?.scrollTo({ top: box.value.scrollHeight })
  measure()
}

let observer: ResizeObserver | undefined
/** Pictures and live text settle just after the first draw. Until then the end stays in view. */
let pinned = props.initial === 'bottom'
const letGo = () => pinned = false
function settle() {
  if (pinned)
    scrollToBottom()
  else
    measure()
}
onMounted(() => {
  if (props.initial === 'bottom')
    scrollToBottom()
  setTimeout(letGo, 3000)
  observer = new ResizeObserver(settle)
  if (box.value)
    observer.observe(box.value)
  if (inner.value)
    observer.observe(inner.value)
})
onBeforeUnmount(() => observer?.disconnect())

provide(STICK_KEY, { isAtBottom, scrollToBottom })
defineExpose({ scrollToBottom, gutter, box, letGo })
</script>

<template>
  <div :class="cn('relative min-h-0 flex-1 overflow-y-hidden', props.class)">
    <div ref="box" class="size-full overflow-y-auto overflow-x-hidden" role="log" tabindex="0" :aria-label="props.ariaLabel" @scroll.passive="measure" @wheel.passive="letGo" @pointerdown="letGo" @keydown="letGo">
      <div ref="inner">
        <slot />
      </div>
    </div>
    <slot name="overlay" />
  </div>
</template>
