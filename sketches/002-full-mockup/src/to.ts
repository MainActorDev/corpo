import type { Directive } from 'vue'
import { router } from './router'

/** v-to="path": a click opens that address. DESIGN reads the same address to link the screens. */
export const to: Directive<HTMLElement, string> = {
  mounted(el, b) {
    el.dataset.to = b.value
    el.addEventListener('click', () => router.push(el.dataset.to!))
  },
  updated(el, b) {
    el.dataset.to = b.value
  },
}
