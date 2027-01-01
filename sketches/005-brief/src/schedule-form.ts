// The form of a schedule as text, and what the server gets.
import type { LimitsAnswer, ScheduleFields, ScheduleInfo } from '../../../server/src/api-types.ts'
import { dollars, microsOf } from '@web/state/format'

const MIN = 60_000
export interface ScheduleDraft { agentId: string, title: string, instructions: string, time: string, days: number[], timeZone: string, minutes: number, money: string }
export type Field = 'agentId' | 'title' | 'instructions' | 'time' | 'days' | 'timeZone' | 'money'
export interface Wrong { field: Field, says: string }

export const draftOf = (s: Pick<ScheduleInfo, keyof ScheduleFields>, hasAgent: boolean): ScheduleDraft =>
  ({ agentId: hasAgent ? s.agentId : '', title: s.title, instructions: s.instructions, time: s.time, days: [...s.days], timeZone: s.timeZone, minutes: s.limits.ms / MIN, money: dollars(s.limits.micros) })
export const emptyDraft = (timeZone: string): ScheduleDraft => ({ agentId: '', title: '', instructions: '', time: '08:00', days: [1, 2, 3, 4, 5], timeZone, minutes: 10, money: '0.50' })

/** The first field that is not right, or the fields as the API takes them. */
export function fieldsOf(d: ScheduleDraft, bounds: LimitsAnswer['bounds']): ScheduleFields | Wrong {
  if (!d.title.trim()) return { field: 'title', says: 'Give the schedule a title.' }
  if (!d.agentId) return { field: 'agentId', says: 'Choose the agent that does it.' }
  if (!d.instructions.trim()) return { field: 'instructions', says: 'Write what the agent should do.' }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) return { field: 'time', says: 'Type a time from 00:00 to 23:59.' }
  if (!d.days.length) return { field: 'days', says: 'Choose at least one day.' }
  const micros = microsOf(d.money)
  const { min, max } = bounds.taskMicros
  if (micros === undefined) return { field: 'money', says: 'Type an amount in dollars, such as 1.50.' }
  if (micros < min || micros > max) return { field: 'money', says: micros < min ? `The smallest is $${dollars(min)}.` : `The largest is $${dollars(max)}.` }
  return { agentId: d.agentId, title: d.title.trim(), instructions: d.instructions.trim(), time: d.time, days: [...d.days].sort(), timeZone: d.timeZone, limits: { ms: d.minutes * MIN, micros } }
}
