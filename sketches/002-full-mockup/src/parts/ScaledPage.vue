<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, ref } from 'vue'
import { frozen } from '../size'

/** Draws its content at a real page width, then scales it to the space it gets. */
const props = withDefaults(defineProps<{ width?: number }>(), { width: 640 })
const box = ref<HTMLElement | null>(null)
const page = ref<HTMLElement | null>(null)
const { width: space } = useElementSize(box)
const { height } = useElementSize(page)
const scale = computed(() => space.value / props.width)
</script>

<template>
  <div ref="box" class="w-full overflow-hidden" :style="frozen.on ? undefined : { height: `${height * scale}px` }">
    <div ref="page" class="origin-top-left" :style="frozen.on ? { width: `${width}px`, zoom: scale || 1 } : { width: `${width}px`, transform: `scale(${scale})` }">
      <slot />
    </div>
  </div>
</template>
