// Keeps every shown answer of the server up to date: load, remember how new it is, load again when an event says so.
import { computed, onScopeDispose, reactive, shallowReactive, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { LiveChange, Me, Read } from '../../../server/src/api-types.ts'
import { get, problemOf, type Problem } from './api.ts'
import { runClock } from './clock.ts'

interface Entry {
  url: string
  data: Read | null
  problem: Problem | null
  /** The event number of the shown answer, and the one it should at least have. */
  asOf: number
  wanted: number
  users: number
  loading: boolean
  again: boolean
  /** When it was asked for last, and the request that waits until the pause after that is over. See PAUSE_MS. */
  askedAt: number
  later: ReturnType<typeof setTimeout> | undefined
}

const JOIN_MS = 30
const NOTICE_MS = 2000
/** Home counts everything in Corpo, and every step of an agent changes it. So while changes stream in, it is asked for at most this often. */
const PAUSE_MS: Record<string, number> = { '/api/home': 2000 }
const entries = new Map<string, Entry>()
/** Goes up when everything known is void: another account, or another database. Answers asked for before that are dropped. */
let era = 0
let lastEvent = 0

function entryOf(url: string): Entry {
  let e = entries.get(url)
  if (!e) entries.set(url, e = shallowReactive<Entry>({ url, data: null, problem: null, asOf: -1, wanted: 0, users: 0, loading: false, again: false, askedAt: -Infinity, later: undefined }))
  return e
}

async function load(e: Entry): Promise<void> {
  if (e.loading) { e.again = true; return }
  e.loading = true
  e.again = false
  e.askedAt = performance.now()
  clearTimeout(e.later)
  e.later = undefined
  const asked = era
  let again = 0
  try {
    const answer = await get<Read>(e.url)
    if (asked !== era) e.again = true
    else {
      // Never an older answer over a newer one.
      if (Number(answer.asOf) >= e.asOf) {
        e.asOf = Number(answer.asOf)
        e.data = answer
        e.problem = null
      }
      if (Number(answer.asOf) < e.wanted) again = 500
    }
  } catch (error) {
    if (asked === era) {
      e.problem = problemOf(error)
      if (e.problem.code === 'unreachable' || e.problem.code === 'internal') again = 2000
    }
  }
  e.loading = false
  if (e.users === 0) return
  if (e.again) void load(e)
  // Without a stream there is no use in asking: everything is loaded again when it is back.
  else if (again) setTimeout(() => { if (e.users && connection.open && (e.problem || e.asOf < e.wanted)) loadPaced(e) }, again)
}

/** At once after a quiet time, else as soon as the pause is over. That one request answers for everything that changed meanwhile. */
function loadPaced(e: Entry): void {
  const wait = e.askedAt + (PAUSE_MS[e.url] ?? 0) - performance.now()
  if (wait <= 0) void load(e)
  else e.later ??= setTimeout(() => { void load(e) }, wait)
}

/** What is to be loaded, and whether it must not wait for a pause. */
const due = new Map<Entry, boolean>()
let joining: ReturnType<typeof setTimeout> | undefined
function loadSoon(e: Entry, atOnce: boolean): void {
  if (!e.users) return
  due.set(e, atOnce || due.get(e) === true)
  joining ??= setTimeout(() => {
    joining = undefined
    const all = [...due]
    due.clear()
    for (const [x, mustNotWait] of all) {
      if (mustNotWait) void load(x)
      else loadPaced(x)
    }
  }, JOIN_MS)
}

/** Who wants to know that something changed, without an answer that is kept here. The page of a plugin asks for its data itself. */
const bells = new Map<string, Set<() => void>>()
const ringing = new Set<() => void>()
function ring(url: string): void {
  for (const then of bells.get(url) ?? []) {
    if (ringing.has(then)) continue
    ringing.add(then)
    setTimeout(() => { ringing.delete(then); if (bells.get(url)?.has(then)) then() }, JOIN_MS)
  }
}
/** Calls this when the answer at this address is different now, as long as the component lives. */
export function useSignal(url: string, then: () => void): void {
  const mine = bells.get(url) ?? new Set()
  bells.set(url, mine.add(then))
  onScopeDispose(() => { mine.delete(then) })
}

/** The owner himself changed these answers, at this event. He sees it at once. */
export const changed = (urls: readonly string[], at: string): void => heard(urls, at, true)

/** These answers changed at this event. Those that already include it are left alone. */
function heard(urls: readonly string[], at: string, atOnce: boolean): void {
  for (const url of urls) {
    ring(url)
    const e = entries.get(url)
    if (!e || e.asOf >= Number(at)) continue
    e.wanted = Math.max(e.wanted, Number(at))
    loadSoon(e, atOnce)
  }
}

function forget(e: Entry): void {
  clearTimeout(e.later)
  entries.delete(e.url)
}

/** Pages that are not open are forgotten, because nobody can say whether they are still right. */
function reloadShown(atOnce: boolean): void {
  for (const e of entries.values()) {
    if (e.users) loadSoon(e, atOnce)
    else forget(e)
  }
}

/** The answer at this address, kept up to date while the component lives. Without an address it asks nothing. */
export function useAnswer<T extends Read>(address: MaybeRefOrGetter<string | null | undefined>) {
  const entry = shallowRef<Entry | null>(null)
  const leave = (): void => { if (entry.value) entry.value.users-- }
  watch(() => toValue(address), url => {
    leave()
    const e = url ? entryOf(url) : null
    if (e) {
      e.users++
      if (e.asOf < 0 || e.asOf < e.wanted || e.problem) void load(e)
    }
    entry.value = e
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(leave)
  return reactive({
    data: computed(() => (entry.value?.data ?? null) as T | null),
    problem: computed(() => entry.value?.problem ?? null),
    reload: () => { if (entry.value) void load(entry.value) },
  })
}

// The stream

export const connection = reactive({ open: false, notice: false })
let source: EventSource | null = null
let retry: ReturnType<typeof setTimeout> | undefined
let noticing: ReturnType<typeof setTimeout> | undefined
let failures = 0
let wanted = false
let signedOut = (): void => {}

function setOpen(open: boolean): void {
  connection.open = open
  runClock(open)
  if (open || !wanted) {
    clearTimeout(noticing)
    noticing = undefined
    connection.notice = false
  } else noticing ??= setTimeout(() => { connection.notice = true }, NOTICE_MS)
}

function open(): void {
  source?.close()
  clearTimeout(retry)
  const es = source = new EventSource(`/api/live?after=${lastEvent}`)
  const seen = (e: Event): void => { lastEvent = Number((e as MessageEvent).lastEventId) }
  es.onopen = () => {
    failures = 0
    setOpen(true)
    // Whether a step really runs is known only to the server process, and that may be a new one.
    reloadShown(false)
  }
  es.addEventListener('change', e => {
    seen(e)
    const change = JSON.parse((e as MessageEvent<string>).data) as LiveChange
    heard(change.changed, change.id, false)
  })
  es.addEventListener('reset', e => {
    seen(e)
    era++
    for (const x of entries.values()) { x.asOf = -1; x.wanted = 0 }
    for (const url of bells.keys()) ring(url)
    reloadShown(true)
  })
  es.onerror = () => { if (es === source) void lost() }
}

/** The stream ended. The session may be over, or the server is away for a moment. */
async function lost(): Promise<void> {
  source?.close()
  source = null
  setOpen(false)
  clearTimeout(retry)
  const me = await get<Me>('/api/me').catch(() => null)
  if (!wanted || source) return
  if (me && !me.signedIn) return signedOut()
  clearTimeout(retry)
  retry = setTimeout(open, Math.min(5000, 500 * 2 ** failures++))
}

export function tryNow(): void {
  if (!wanted) return
  failures = 0
  open()
}

/** Starts with the first event that the answer of /api/me does not include. */
export function startLive(asOf: string, whenOver: () => void): void {
  if (wanted) return
  wanted = true
  signedOut = whenOver
  lastEvent = Number(asOf)
  setOpen(false)
  open()
}

/** Forgets every answer, so the next one at this browser sees nothing of the last. */
export function stopLive(): void {
  wanted = false
  source?.close()
  source = null
  clearTimeout(retry)
  setOpen(false)
  era++
  for (const e of entries.values()) forget(e)
}

window.addEventListener('offline', () => { if (wanted) void lost() })
window.addEventListener('online', tryNow)
// A phone that slept can hold a stream that is dead without knowing it.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tryNow() })
