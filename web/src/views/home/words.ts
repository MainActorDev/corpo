// How Home writes sums and problems. Times follow the browser, and the days of the numbers come from the server.
import type { HomeAnswer, HomeProblem, Measured, SwitchReason } from '../../../../server/src/api-types.ts'
import { ahead, dayName as nameOfDay, timeOf } from '../../state/format'
import { amount } from '../../state/models'

/** A day of the API, such as 2026-12-29: "Tue 29 Dec". */
export const dayName = (day: string): string => nameOfDay(day).replace(',', '')
/** Whole cents. The page of a task has every digit. */
export const money = (micros: number): string => micros > 0 && micros < 5000 ? 'under $0.01' : `$${(micros / 1e6).toFixed(2)}`
export const costWord = (c: { micros: number, measured: Measured }): string => amount(c.micros, c.measured, money)
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`
/** What the Coordinator does in a turn. */
export const readsChat = (project: string): string => `Reads the chat of ${project}`
/** Whether the day of the limits starts together with a day of this browser. */
export const sameMidnight = (start: number): boolean => new Date(start).setHours(0, 0, 0, 0) === start

const LIMITS: Record<string, string> = { time: 'You stopped it at its time limit', money: 'You stopped it at its money limit', no_progress: 'You stopped it because it did not get on', provider: 'You stopped it because its AI model failed' }
const MODEL: Record<SwitchReason, string> = { credit: 'has no credit', key: 'does not accept the key', no_key: 'has no key', missing: 'is not known to its service', busy: 'gets too many requests', failing: 'gives errors', unreachable: 'cannot be reached' }
export function problemWord(p: HomeProblem, day: HomeAnswer['day']): string {
  if (p.kind === 'stopped') return LIMITS[p.reason ?? ''] ?? 'You stopped it'
  if (p.kind === 'model') return `It ${MODEL[p.reason]}. Corpo leaves it out until ${timeOf(p.until)}.`
  if (p.kind === 'agent') return 'It gets no new work.'
  return `Nothing new starts before ${sameMidnight(day.end) ? 'midnight' : ahead(day.end)}, unless you allow more.`
}
