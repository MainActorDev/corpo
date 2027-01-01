// Schedules in words, and the form between text and what the server gets.
import type { LimitsAnswer, PluginSchedule, ScheduleFields, ScheduleInfo, ScheduleRunInfo } from '../../../server/src/api-types.ts'
import type { State } from '../parts/states.ts'
import { dayName, dollars, microsOf, when } from './format.ts'

const MIN = 60_000
export const schedulesAt = (project: string): string => `/projects/${project}/schedules`
export const scheduleAt = (project: string, id: string, edit = false): string => `${schedulesAt(project)}/${id}${edit ? '?edit=1' : ''}`
/** Every answer that a change of a schedule touches. The live stream says so too, but a moment later. */
export const scheduleTouches = (project: string): string[] => [`/api/projects/${project}/schedules`, `/api/projects/${project}`, '/api/projects', '/api/agents', '/api/questions', '/api/home']

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const weekdays: readonly (readonly [number, string])[] = DAYS.map((d, i) => [i + 1, d])
/** "Every day", "Monday to Friday" or "Monday, Thursday". */
function daysWord(days: readonly number[]): string {
  const d = [...days].sort()
  if (d.length === 7) return 'Every day'
  if (d.length > 2 && d.at(-1)! - d[0]! === d.length - 1) return `${DAYS[d[0]! - 1]} to ${DAYS[d.at(-1)! - 1]}`
  return d.map(n => DAYS[n - 1]).join(', ')
}
export const zoneWord = (zone: string): string => zone.replaceAll('_', ' ')
export const planWord = (s: Pick<ScheduleFields, 'days' | 'time'>): string => `${daysWord(s.days)} at ${s.time}`

export const runOpen = (s: ScheduleInfo): ScheduleRunInfo | undefined => s.runs.find(r => r.result === 'open')
/** "2 h 10 min" */
function hoursWord(ms: number): string {
  const min = Math.round(ms / MIN)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}
/** The check runs every minute, so a few minutes say nothing. After that Corpo was not running: nothing else makes a start late. */
export function lateWord(r: ScheduleRunInfo): string {
  const late = r.startedAt && r.plannedAt ? r.startedAt - r.plannedAt : 0
  return late >= 5 * MIN ? `Started ${hoursWord(late)} late, because Corpo was not running` : ''
}
export function resultOf(r: ScheduleRunInfo): { status: State, word: string } {
  if (r.result === 'open') return r.task?.state === 'needs_you' ? { status: 'needs', word: 'Needs you' } : r.task?.state === 'working' ? { status: 'working', word: 'Working' } : { status: 'queued', word: 'Starts next' }
  return r.result === 'done' ? { status: 'done', word: 'Done' } : { status: 'halted', word: { 'stopped': 'Stopped', 'left out': 'Left out', 'not started': 'Not started' }[r.result] }
}
/** The day of a run, or when it was started by hand. */
export const runDay = (r: ScheduleRunInfo): string => r.day ? dayName(r.day) : `By hand, ${r.startedAt ? when(r.startedAt) : ''}`

/** The form as text. */
export interface ScheduleDraft { agentId: string, title: string, instructions: string, time: string, days: number[], timeZone: string, minutes: number, money: string }
export type ScheduleField = Exclude<keyof ScheduleDraft, 'minutes' | 'timeZone'>
export interface WrongField { field: ScheduleField, says: string }

/** An agent that was removed is no choice any more. */
export const draftOfSchedule = (s: ScheduleInfo): ScheduleDraft =>
  ({ agentId: s.agent ? s.agentId : '', title: s.title, instructions: s.instructions, time: s.time, days: [...s.days], timeZone: s.timeZone, minutes: s.limits.ms / MIN, money: dollars(s.limits.micros) })
/** `suggested`: what a plugin proposes. The agent and the time zone stay the choice of the owner. */
export const newSchedule = (suggested?: PluginSchedule | null, agentId = ''): ScheduleDraft => ({
  agentId, title: '', instructions: '', time: '08:00', days: [1, 2, 3, 4, 5, 6, 7], minutes: 10, money: '0.50',
  ...suggested ? { title: suggested.title, instructions: suggested.instructions, time: suggested.time, days: [...suggested.days], minutes: suggested.limits.ms / MIN, money: dollars(suggested.limits.micros) } : {},
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
})

/** The first field that is not right, or the fields as the server takes them. */
export function fieldsOfSchedule(d: ScheduleDraft, bounds: LimitsAnswer['bounds']): ScheduleFields | WrongField {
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

/** What is not saved yet, as text for the clipboard. */
export function scheduleChanges(from: ScheduleDraft, to: ScheduleDraft, agentName: (id: string) => string): string {
  const lines = (d: ScheduleDraft) => [
    `Title: ${d.title}`, `Agent: ${agentName(d.agentId)}`, `Time: ${d.time}`, `Days: ${daysWord(d.days)}`, `Time zone: ${d.timeZone}`, `Most time for one run: ${d.minutes} min`, `Most money for one run: $${d.money}`, `Instructions:\n${d.instructions}`,
  ]
  const before = lines(from)
  return lines(to).filter((line, i) => line !== before[i]).join('\n')
}
