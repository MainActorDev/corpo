import { onBeforeUnmount, ref } from 'vue'

/** Copies text and says so for two seconds. Falls back to a hidden field where the clipboard is closed (a page opened from a file). */
export function useCopy() {
  const copied = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
    }
    catch {
      const field = Object.assign(document.createElement('textarea'), { value: text })
      field.style.cssText = 'position:fixed;opacity:0'
      document.body.append(field)
      field.select()
      document.execCommand('copy')
      field.remove()
    }
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => copied.value = false, 2000)
  }
  onBeforeUnmount(() => clearTimeout(timer))
  return { copied, copy }
}
