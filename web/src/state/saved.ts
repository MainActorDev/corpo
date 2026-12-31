// A setting that is saved as soon as it changes: a switch, a stepper, a list.
import { computed, shallowRef, watch, type ShallowRef } from 'vue'
import type { Read } from '../../../server/src/api-types.ts'
import { changed } from './live.ts'
import type { Problem } from './api.ts'
import { useSending } from './sending.ts'

/** The server heard it and said no, so the same again would not help. */
export const isRefused = (p: Problem | null): boolean => p !== null && p.code !== 'unreachable' && p.code !== 'internal'

/**
 * Shows what was picked at once, and the server's own value again as soon as the page has an answer that includes it.
 * Picks that come while one is on its way are not lost: the last one is sent after it.
 * With `undo` a pick that the server refuses is taken back. The problem stays, for the words next to it.
 */
export function useSaved<T>(name: string, answer: () => Read | null, now: () => T, send: (value: T) => [url: string, content: object], shows: readonly string[], undo = false) {
  const sending = useSending(name)
  const picked: ShallowRef<{ value: T } | null> = shallowRef(null)
  let savedAt = Infinity
  const settle = (): void => { if (picked.value && Number(answer()?.asOf ?? -1) >= savedAt) picked.value = null }
  watch(answer, settle)

  async function set(value: T): Promise<void> {
    picked.value = { value }
    savedAt = Infinity
    if (sending.busy.value) return
    for (;;) {
      const mine: { value: T } = picked.value!
      const saved = await sending.send<Read>(...send(mine.value))
      if (!saved) {
        if (!undo || !isRefused(sending.problem.value)) return
        if (picked.value !== mine) continue
        picked.value = null
        return
      }
      if (picked.value !== mine) continue
      savedAt = Number(saved.asOf)
      settle()
      return changed(shows, saved.asOf)
    }
  }
  return { value: computed((): T => picked.value ? picked.value.value : now()), problem: sending.problem, busy: sending.busy, set, again: () => { if (picked.value) void set(picked.value.value) } }
}
