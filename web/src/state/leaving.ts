// The question before a page is left with something that is not saved.
import { computed, shallowRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { session } from './session.ts'

/** `forget` drops what was typed. When the session is over nothing is asked, and it waits for the next sign-in. */
export function useLeaving(dirty: () => boolean, forget: () => void) {
  const decide = shallowRef<((go: boolean) => void) | null>(null)
  const guard = async (): Promise<boolean> => {
    if (!session.signedIn) return true
    if (dirty() && !await new Promise<boolean>(done => { decide.value = done })) return false
    forget()
    return true
  }
  onBeforeRouteLeave(guard)
  onBeforeRouteUpdate(guard)
  return {
    asking: computed(() => decide.value !== null),
    answer: (go: boolean): void => {
      decide.value?.(go)
      decide.value = null
    },
  }
}
