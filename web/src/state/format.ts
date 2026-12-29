// How numbers, times and states read. One place, so that every page says the same.
import type { StepLine, TaskInfo, TaskState } from '../../../server/src/api-types.ts'
import type { Status } from '../parts/states.ts'
import { now } from './clock.ts'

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
export const elapsed = (t: TaskInfo): number => t.used.ms + (t.runningSince === null ? 0 : Math.max(0, now.value - t.runningSince))

export const statusOf: Record<TaskState, Status> = { waiting: 'waiting', queued: 'queued', working: 'working', needs_you: 'needs', stopped: 'halted', done: 'done' }
export const ended = (s: TaskState): boolean => s === 'done' || s === 'stopped'

const TOOLS: Record<string, string> = { list_files: 'Looks at the files', read_file: 'Reads', write_file: 'Writes', ask_owner: 'Asks you', hand_in: 'Hands in the work' }
/** What the agent does now, in words. */
export function doing(step: StepLine | null | undefined): string {
  if (!step) return 'Between two steps'
  if (step.kind === 'model') return 'Decides what to do next'
  const words = TOOLS[step.tool ?? ''] ?? 'Uses a tool'
  return step.target ? `${words} ${step.target}` : words
}
