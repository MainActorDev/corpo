// How numbers, times and states read. One place, so that every page says the same.
import { computed } from 'vue'
import type { StepLine, TaskInfo, TaskState } from '../../../server/src/api-types.ts'
import type { Status } from '../parts/states.ts'
import { now, serverNow } from './clock.ts'
import { toolOfPlugin, toolWord } from './plugin-tools.ts'

/** 1:05, or 1:02:05 from an hour on. */
export function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}
export function took(ms: number): string {
  const s = Math.max(0, ms) / 1000
  return s < 0.1 ? `${Math.round(s * 1000)}ms` : s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s`
}
const short = (n: number, digits: number): string => String(Number(n.toFixed(digits)))
/** 950, 1.2k, 30k, 1M */
export const count = (n: number): string => n < 1000 ? String(n) : n < 999_950 ? `${short(n / 1000, 1)}k` : `${short(n / 1e6, 2)}M`
/** Small sums keep the digits that say something. */
export function money(micros: number): string {
  const usd = micros / 1e6
  return `$${usd === 0 || usd >= 0.1 ? usd.toFixed(2) : usd.toFixed(usd < 0.001 ? 6 : 4)}`
}
export const bytes = (n: number): string => n < 1000 ? `${n} B` : `${(n / 1000).toFixed(1)} kB`
export const lines = (text: string): string[] => text.replace(/\n$/, '').split('\n')

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
export const timeOf = (at: number): string => clock.format(at)
export const dayOf = (at: number): string => day.format(at)

/** The time worked so far. It goes on only while the server says that it works on the task. */
export const elapsed = (t: Pick<TaskInfo, 'used' | 'runningSince'>): number => t.used.ms + (t.runningSince === null ? 0 : Math.max(0, now.value - t.runningSince))

/** The model that really works on it: its backup, while that goes on. */
export const modelOf = (t: Pick<TaskInfo, 'agent' | 'backup'>): string => t.backup?.model ?? t.agent.model

export const statusOf: Record<TaskState, Status> = { waiting: 'waiting', queued: 'queued', working: 'working', needs_you: 'needs', stopped: 'halted', done: 'done' }
export const ended = (s: TaskState): boolean => s === 'done' || s === 'stopped'

/** A task that waits for the page camera waits for no other task, so it says so. Undefined for the usual word. */
export const wordOf = (t: Pick<TaskInfo, 'waitsForCamera'>): string | undefined => t.waitsForCamera ? 'Waits for pictures of its pages' : undefined

const TOOLS: Record<string, string> = {
  list_files: 'Looks at the files', read_file: 'Reads', write_file: 'Writes', ask_owner: 'Asks you', hand_in: 'Hands in the work', open_skill: 'Opens the skill',
  save_direction: 'Saves', look_at_pages: 'Looks at its pages', show_directions: 'Asks you to pick',
}
/** While the answer of a model is on its way. Nobody sees more of it until it is whole. */
export const THINKING = 'Thinking and writing'
/** What the agent does now, in words. */
export function doing(step: StepLine | null | undefined): string {
  if (!step) return 'Between two steps'
  if (step.kind === 'model') return THINKING
  if (toolOfPlugin(step.tool)) return `Uses ${toolWord(step.tool)}`
  const words = TOOLS[step.tool ?? ''] ?? 'Uses a tool'
  return step.target ? `${words} ${step.target}` : words
}

/** Every digit that is there, at least two after the point. Whole numbers only, so nothing is rounded: 1384 is 0.001384, 1500000 is 1.50. */
export function dollars(micros: number): string {
  const all = String(Math.abs(micros)).padStart(7, '0')
  return `${micros < 0 ? '-' : ''}${all.slice(0, -6)}.${all.slice(-6).replace(/0{1,4}$/, '')}`
}
/** What was typed, in micro-dollars. Undefined when it is not an amount. The digits are moved, never multiplied. */
export function microsOf(text: string): number | undefined {
  const m = /^\$?\s*(\d{1,9}|\d{1,3}(?:,\d{3})+)?(?:\.(\d{0,6}))?$/.exec(text.trim())
  if (!m || !m[1] && !m[2]) return undefined
  return Number((m[1] ?? '0').replaceAll(',', '') + (m[2] ?? '').padEnd(6, '0'))
}
/** 1,000,000 */
export const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',')

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const dateOfYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
/** "today 09:38", "28 Dec 09:38", or "28 Dec 2025" for another year. */
export function when(at: number): string {
  const [then, today] = [new Date(at), new Date(serverNow())]
  if (then.toDateString() === today.toDateString()) return `today ${clock.format(at)}`
  return then.getFullYear() === today.getFullYear() ? `${date.format(at)} ${clock.format(at)}` : dateOfYear.format(at)
}
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const midnight = (at: number): number => new Date(at).setHours(0, 0, 0, 0)
/** It changes only at midnight, so what shows it is drawn again only then. */
const today = computed(() => midnight(now.value))
const daysAway = (at: number): number => Math.round((midnight(at) - today.value) / 86_400_000)
/** "today 09:38", "yesterday 16:40", "28 Dec 09:00", or "28 Dec 2025" for what is nearly a year old. */
export function past(at: number): string {
  const days = daysAway(at)
  if (days < -300) return dateOfYear.format(at)
  return `${days === 0 ? 'today' : days === -1 ? 'yesterday' : date.format(at)} ${clock.format(at)}`
}
/** "today 13:00", "tomorrow 06:00" or "Mon 4 Jan 09:00". */
export function ahead(at: number): string {
  const days = daysAway(at)
  return `${days === 0 ? 'today' : days === 1 ? 'tomorrow' : weekday.format(at).replace(',', '')} ${clock.format(at)}`
}
/** A day of the API, such as 2026-12-29. It has no time zone of its own. */
export const dayName = (iso: string): string => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(`${iso}T12:00:00Z`))
