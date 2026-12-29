import { useWindowSize } from '@vueuse/core'
import { computed } from 'vue'

const { width } = useWindowSize()
export const atLeast = (px: number) => computed(() => width.value >= px)
export const phone = computed(() => width.value < 768)
