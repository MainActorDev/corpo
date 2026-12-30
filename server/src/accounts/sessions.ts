import { randomBytes } from 'node:crypto'
import { newId, type Store } from '../db/store.ts'
import { sha256 } from './codes.ts'

const DAY_MS = 24 * 60 * 60_000
export const IDLE_MS = 7 * DAY_MS
export const MAX_MS = 30 * DAY_MS
const TOUCH_EVERY_MS = 60_000

export interface Session { id: string; device: string; created_at: number; last_seen_at: number; expires_at: number }

/** Only inside write(). Returns the secret for the cookie; the database holds just its checksum. */
export function createSession(store: Store, userAgent: string | undefined): { token: string; session: Session } {
  const now = store.now()
  const token = randomBytes(32).toString('base64url')
  const session = { id: newId(), device: deviceName(userAgent), created_at: now, last_seen_at: now, expires_at: now + IDLE_MS }
  store.run('delete from session where expires_at<=?', now)
  store.run('insert into session(id,token_hash,device,created_at,last_seen_at,expires_at) values(?,?,?,?,?,?)',
    session.id, sha256(token), session.device, now, now, session.expires_at)
  return { token, session }
}

export const findSession = (store: Store, token: string): Session | undefined =>
  store.get<Session>('select id, device, created_at, last_seen_at, expires_at from session where token_hash=? and expires_at>?', sha256(token), store.now())

export const isAlive = (store: Store, id: string): boolean =>
  store.get('select 1 from session where id=? and expires_at>?', id, store.now()) !== undefined

/** Moves the end of the session on, at most once a minute and never past 30 days. Returns true when it did. */
export function touchSession(store: Store, s: Session): boolean {
  const now = store.now()
  if (now - s.last_seen_at < TOUCH_EVERY_MS) return false
  s.last_seen_at = now
  s.expires_at = Math.min(now + IDLE_MS, s.created_at + MAX_MS)
  return store.write(() => store.run('update session set last_seen_at=?, expires_at=? where id=?', now, s.expires_at, s.id)) === 1
}

export const listSessions = (store: Store): Session[] =>
  store.all<Session>('select id, device, created_at, last_seen_at, expires_at from session where expires_at>? order by last_seen_at desc, id', store.now())

/** Only inside write(). */
export function endSession(store: Store, id: string): boolean {
  const ended = store.run('delete from session where id=?', id) === 1
  if (ended) store.event('session.ended', {}, { session: id })
  return ended
}

/** Ends every session but this one and returns their ids. */
export const endOtherSessions = (store: Store, keep: string, by: string | null): string[] => store.write(() => {
  const ids = store.all<{ id: string }>('select id from session where id<>?', keep).map(s => s.id)
  for (const id of ids) endSession(store, id)
  return ids
}, by)

type Names = readonly [RegExp, string][]
const BROWSERS: Names = [[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']]
const SYSTEMS: Names = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Macintosh|Mac OS X/, 'Mac'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']]

/** A rough name that the owner recognises. Only this is kept, not the whole header. */
export function deviceName(userAgent = ''): string {
  const pick = (names: Names) => names.find(([test]) => test.test(userAgent))?.[1]
  const browser = pick(BROWSERS)
  const system = pick(SYSTEMS)
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? 'Unknown device'
}
