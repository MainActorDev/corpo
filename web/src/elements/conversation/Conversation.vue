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

/** The reader is at the end, so what comes new stays in view. */
let follow = props.initial === 'bottom'
let holding = false
/** Where the box stood when it was measured last. Only a move of the reader changes `follow`, not content that grows. */
let lastTop = 0

function measure() {
  const el = box.value
  if (!el)
    return
  isAtBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  gutter.value = el.offsetWidth - el.clientWidth
}
function onScroll() {
  measure()
  const top = box.value?.scrollTop ?? 0
  if (isAtBottom.value)
    follow = true
  else if (top < lastTop - 1)
    follow = false
  // The browser itself can move the box up by one pixel when content comes. Slow moves of the reader still add up.
  else if (top < lastTop)
    return
  lastTop = top
}
function scrollToBottom() {
  follow = true
  box.value?.scrollTo({ top: box.value.scrollHeight })
  lastTop = box.value?.scrollTop ?? 0
  measure()
}
/** For something the reader opens himself: it grows where it is and nothing jumps. */
function hold() {
  holding = true
}

let observer: ResizeObserver | undefined
function settle() {
  if (follow && !holding)
    return scrollToBottom()
  measure()
  if (holding)
    follow = isAtBottom.value
  holding = false
}
onMounted(() => {
  if (follow)
    scrollToBottom()
  observer = new ResizeObserver(settle)
  if (box.value)
    observer.observe(box.value)
  if (inner.value)
    observer.observe(inner.value)
})
onBeforeUnmount(() => observer?.disconnect())

provide(STICK_KEY, { isAtBottom, scrollToBottom })
defineExpose({ scrollToBottom, gutter, box, hold })
</script>

<template>
  <div :class="cn('relative min-h-0 flex-1 overflow-y-hidden', props.class)">
    <!-- Not announced as a log: clocks and counters inside change all the time. App.vue announces what matters. -->
    <div ref="box" class="size-full overflow-y-auto overflow-x-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" tabindex="0" :aria-label="props.ariaLabel" data-scroll @scroll.passive="onScroll">
      <div ref="inner">
        <slot />
      </div>
    </div>
    <slot name="overlay" />
  </div>
</template>
