// What the owner does: text that survives a reload, and one request id for each action.
import { ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { post, problemOf, type Problem } from './api.ts'

const TYPED = 'corpo.typed:'
const SENT = 'corpo.sent:'

/** Private windows and full storage throw. Then the text just does not survive a reload. */
const store = {
  get: (key: string): string | null => { try { return sessionStorage.getItem(key) } catch { return null } },
  /** False when there is no room. Then the older text goes too, because it would come back as if it were the newest. */
  set: (key: string, value: string): boolean => {
    try {
      if (value) sessionStorage.setItem(key, value)
      else sessionStorage.removeItem(key)
      return true
    } catch {
      try { sessionStorage.removeItem(key) } catch { /* see above */ }
      return false
    }
  },
}

export function forgetTyped(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(TYPED) || key.startsWith(SENT)) sessionStorage.removeItem(key)
  } catch { /* see above */ }
}

/** A text box that keeps what is typed under this name until it is sent. `full` hears that it could not be kept. */
export function useTyped(name: MaybeRefOrGetter<string>, full?: () => void): Ref<string> {
  const text = ref('')
  watch(() => toValue(name), n => { text.value = store.get(TYPED + n) ?? '' }, { immediate: true, flush: 'sync' })
  watch(text, t => { if (!store.set(TYPED + toValue(name), t)) full?.() }, { flush: 'sync' })
  return text
}

/** crypto.randomUUID is missing on plain http from another device. */
export const newId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')

/** The same content keeps its id until it went through, also after a reload. So a retry never happens twice. */
function requestIdFor(name: string, what: string): string {
  const saved = store.get(SENT + name)
  if (saved) {
    const last = JSON.parse(saved) as { what: string; id: string }
    if (last.what === what) return last.id
  }
  const id = newId()
  store.set(SENT + name, JSON.stringify({ what, id }))
  return id
}

/** `inMemory`: the content does not survive a reload, so nothing of it is written into the browser either. */
export function useSending(name: MaybeRefOrGetter<string>, inMemory = false) {
  const busy = ref(false)
  const problem = ref<Problem | null>(null)
  let last: { what: string; id: string } | null = null

  /** Undefined when it did not work, or while the action before is still on its way. */
  async function send<T>(url: string, content: object = {}): Promise<T | undefined> {
    if (busy.value) return undefined
    busy.value = true
    problem.value = null
    const key = toValue(name)
    const what = JSON.stringify([url, content])
    if (last?.what !== what) last = { what, id: inMemory ? newId() : requestIdFor(key, what) }
    try {
      const answer = await post<T>(url, { requestId: last.id, ...content })
      last = null
      store.set(SENT + key, '')
      return answer
    } catch (e) {
      problem.value = problemOf(e)
      return undefined
    } finally {
      busy.value = false
    }
  }
  /** The owner gave it up, so nothing of its content stays in the browser. */
  function forget(): void {
    last = null
    store.set(SENT + toValue(name), '')
  }
  return { busy, problem, send, forget }
}
