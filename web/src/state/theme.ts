import { ref } from 'vue'

/** public/theme.js sets the class before the first paint. This only follows it. */
export const dark = ref(document.documentElement.classList.contains('dark'))
export function setDark(on: boolean): void {
  dark.value = on
  document.documentElement.classList.toggle('dark', on)
  try { localStorage.setItem('corpo.theme', on ? 'dark' : 'light') } catch { /* A private window forgets it. */ }
}
