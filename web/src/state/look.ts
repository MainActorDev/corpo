import { ref } from 'vue'

export type TextSize = 'normal' | 'large'
/** public/theme.js sets the class before the first paint. This only follows it. */
export const textSize = ref<TextSize>(document.documentElement.classList.contains('large-chats') ? 'large' : 'normal')
export function setTextSize(size: TextSize): void {
  textSize.value = size
  document.documentElement.classList.toggle('large-chats', size === 'large')
  try { localStorage.setItem('corpo.chats', size) } catch { /* A private window forgets it. */ }
}
