// How the dashboard writes times and sums. All of it follows the time zone of the limits, never the one of the browser.
import type { Measured } from '../../../server/src/api-types.ts'
import { serverNow } from '@web/state/clock'
import { amount } from '@web/state/models'
import { ZONE } from './data.ts'
import type { Problem } from './missing.ts'

const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, ...o })
const clock = f({ hour: '2-digit', minute: '2-digit' })
const date = f({ day: 'numeric', month: 'short' })
const weekday = f({ weekday: 'short', day: 'numeric', month: 'short' })
const full = f({ weekday: 'long', day: 'numeric', month: 'long' })
const iso = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const DAY = 86_400_000
export const clockOf = (at: number): string => clock.format(at)
export const fullDay = (at: number): string => full.format(at)
const away = (at: number) => Math.round((Date.parse(iso.format(at)) - Date.parse(iso.format(serverNow()))) / DAY)
/** "today 09:38", "yesterday 16:40", "28 Dec 09:00" */
export function past(at: number): string {
  const days = away(at)
  return `${days === 0 ? 'today' : days === -1 ? 'yesterday' : date.format(at)} ${clock.format(at)}`
}
/** "today 13:00", "tomorrow 06:00", "Mon 4 Jan 09:00" */
export function ahead(at: number): string {
  const days = away(at)
  return `${days === 0 ? 'today' : days === 1 ? 'tomorrow' : weekday.format(at).replace(',', '')} ${clock.format(at)}`
}
/** A day of the API, such as 2026-12-29: "Tue 29 Dec". */
export const dayName = (day: string): string => weekday.format(Date.parse(`${day}T12:00:00Z`)).replace(',', '')
/** Whole cents. The page of a task has every digit. */
export const money = (micros: number): string => micros > 0 && micros < 5000 ? 'under $0.01' : `$${(micros / 1e6).toFixed(2)}`
export const costWord = (c: { micros: number, measured: Measured }): string => amount(c.micros, c.measured, money)
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`

const LIMITS: Record<string, string> = { time: 'You stopped it at its time limit', money: 'You stopped it at its money limit', no_progress: 'You stopped it because it did not get on', provider: 'You stopped it because its AI model failed' }
const MODEL: Record<string, string> = { credit: 'has no credit', key: 'does not accept the key', no_key: 'has no key', missing: 'is not known to its service', busy: 'gets too many requests', failing: 'gives errors', unreachable: 'cannot be reached' }
export function problemWord(p: Problem): string {
  if (p.kind === 'stopped') return LIMITS[p.reason ?? ''] ?? 'You stopped it'
  if (p.kind === 'model') return `It ${MODEL[p.reason]}. Corpo leaves it out until ${clockOf(p.until)}.`
  if (p.kind === 'agent') return 'It gets no new work.'
  return 'Nothing new starts before midnight, unless you allow more.'
}
