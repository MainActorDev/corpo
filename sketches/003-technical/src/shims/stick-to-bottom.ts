// Plain scroll box in place of `vue-stick-to-bottom`: same two values the library components read.
import type { InjectionKey, Ref } from 'vue'
import { inject } from 'vue'

export interface StickContext { isAtBottom: Ref<boolean>, scrollToBottom: () => void }
export const STICK_KEY: InjectionKey<StickContext> = Symbol('StickToBottom')
export function useStickToBottomContext() {
  const ctx = inject(STICK_KEY)
  if (!ctx)
    throw new Error('Use inside <Conversation>')
  return ctx
}
