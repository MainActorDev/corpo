// What may come from the page of a plugin, and what the app makes of it. A stranger can have written the page, so every message
// is checked for its form and its size before anything else looks at it.
import type { PluginData, PluginPermission } from '../../../server/src/api-types.ts'
import { pluginAt } from './plugin-at.ts'

/** What a permission opens. The server has the list that counts; this one only tells the page what it may call. */
export const TOOLS: Record<PluginPermission, readonly (keyof PluginData)[]> = {
  'briefs.read': ['list_briefs', 'get_brief'],
  'briefs.mark': ['mark_brief', 'mark_story'],
  'schedules.read': ['my_schedules'],
}

/** Of one message from a page, counted in characters. */
const MAX_MESSAGE = 100_000
/** In one second. */
const MAX_MESSAGES = 200

/** True for plain JSON up to the limit. It stops as soon as the limit is reached, so a giant message costs nothing. */
function fits(value: unknown): boolean {
  let room = MAX_MESSAGE
  const rest: unknown[] = [value]
  while (rest.length) {
    const v = rest.pop()
    room -= 2
    if (typeof v === 'string') room -= v.length
    else if (v !== null && typeof v === 'object') {
      const isList = Array.isArray(v)
      if (!isList && Object.getPrototypeOf(v) !== Object.prototype) return false
      const keys = Object.keys(v)
      if (keys.length > room) return false
      for (const k of keys) {
        if (!isList) room -= k.length
        rest.push((v as Record<string, unknown>)[k])
      }
    } else if (v !== null && !['number', 'boolean', 'undefined'].includes(typeof v)) return false
    if (room < 0) return false
  }
  return true
}

type Id = string | number
export interface Message { id: Id | undefined, method: string, params: Record<string, unknown> }
/** An answer of the page, to a ping. */
export interface Reply { id: Id, method: undefined }
export interface Refused { id: Id | undefined, error: { code: number, message: string } }

/** A message in the form of JSON-RPC 2.0, or what is wrong with it. */
export function readMessage(data: unknown): Message | Reply | Refused {
  const m = data as Record<string, unknown> | null
  const id = m !== null && typeof m === 'object' && (typeof m.id === 'number' || typeof m.id === 'string' && m.id.length <= 100) ? m.id : undefined
  const wrong = (message: string): Refused => ({ id, error: { code: -32600, message } })
  if (!fits(data)) return wrong('A message may hold only plain data, up to 100 KB.')
  if (m === null || typeof m !== 'object' || m.jsonrpc !== '2.0') return wrong('This is not a message of JSON-RPC 2.0.')
  if (m.method === undefined && id !== undefined && ('result' in m || 'error' in m)) return { id, method: undefined }
  const params = m.params ?? {}
  if (typeof m.method !== 'string' || typeof params !== 'object' || Array.isArray(params) || m.id !== undefined && id === undefined) return wrong('This is not a message of JSON-RPC 2.0.')
  return { id, method: m.method, params: params as Record<string, unknown> }
}

/** Says true once more than 200 messages came within any one second. */
export function floodGate(): () => boolean {
  const times: number[] = []
  return () => {
    const now = performance.now()
    times.push(now)
    if (times.length <= MAX_MESSAGES) return false
    return now - times.shift()! < 1000
  }
}

/** Every web address in an answer of Corpo. Only a text that is an address as a whole counts. */
export function addressesIn(answer: unknown): string[] {
  const found: string[] = []
  const rest: unknown[] = [answer]
  while (rest.length) {
    const v = rest.pop()
    if (typeof v === 'string') { const u = webAddress(v); if (u) found.push(u.href) }
    else if (v !== null && typeof v === 'object') rest.push(...Object.values(v))
  }
  return found
}
export function webAddress(text: string): URL | null {
  if (!/^https?:\/\//i.test(text)) return null
  try { return new URL(text) } catch { return null }
}

export type Place = { to: string } | { thread: string }
/** Where an address such as corpo:thread/1 leads. Nothing for an address that Corpo does not know. */
export function placeOf(address: string, plugin: string): Place | null {
  const ID = '([\\w-]{1,100})'
  const schedule = new RegExp(`^corpo:schedule/${ID}/${ID}$`).exec(address)
  const thread = new RegExp(`^corpo:thread/${ID}$`).exec(address)
  return address === 'corpo:plugin' ? { to: pluginAt(plugin) } : schedule ? { to: `/projects/${schedule[1]}/schedules/${schedule[2]}` } : thread ? { thread: thread[1]! } : null
}
