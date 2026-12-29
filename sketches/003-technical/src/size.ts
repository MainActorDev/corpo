import { useWindowSize } from '@vueuse/core'
import { computed, reactive } from 'vue'

/** While DESIGN draws a screen: a fixed width, no clock, nothing moving. */
export const frozen = reactive({ on: false, width: 1440 })
const { width } = useWindowSize()
export const atLeast = (px: number) => computed(() => (frozen.on ? frozen.width : width.value) >= px)
export const phone = computed(() => (frozen.on ? frozen.width : width.value) < 768)
