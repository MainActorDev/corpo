// What the API of the app does not have yet, and the dashboard needs. The README lists it too.
import type { AgentInfo, HomeTask, Measured, PausedSchedule, QuestionInfo, Read, RunState, SwitchReason, TaskState } from '../../../server/src/api-types.ts'

/** Money in micro-dollars. It counts what the limits count: the real cost, and for a call that runs now its highest possible cost. */
export interface Cost { micros: number, /** The part of it that is held for calls that run now. */ heldMicros: number, measured: Measured }
/** The last 7 days with today, and the same 7 days one week earlier, up to the same time of day. */
export interface Week { count: number, /** Oldest first, today last. */ days: { day: string, count: number }[], /** Null while Corpo is younger than these days. */ before: number | null }

export interface DashProject {
  id: string, name: string, working: number, waitsForYou: number
  /** In the last 30 days. */
  finished: number, cost: Cost
  /** Null while nothing happened in it. */
  lastAt: number | null
}
export interface DashAgent {
  id: string, name: string, about: string, builtin: string | null, pausedAt: number | null
  /** Its open tasks. One that works comes first, then the newest. */
  now: { title: string, threadId: string, projectId: string, state: TaskState } | null, open: number
  /** In the last 30 days. */
  finished: number, stopped: number, cost: Cost
}
export type Problem =
  | { kind: 'stopped', id: string, title: string, project: { id: string, name: string }, agent: AgentInfo, /** The reason of its last question, or null when the owner just stopped it. */ reason: string | null, at: number }
  | { kind: 'model', id: string, name: string, reason: SwitchReason, until: number }
  | { kind: 'agent', id: string, name: string, at: number }
  | { kind: 'limit', limitMicros: number }
/** One bar of a lane: a run that touched today. */
export interface LaneRun { id: string, title: string, threadId: string | null, project: { id: string, name: string }, startedAt: number, endedAt: number | null, state: RunState, cost: Cost }
/** A start that a schedule has still to make today. */
export interface LanePlan { id: string, title: string, project: { id: string, name: string }, at: number }
export interface Lane { agent: { id: string, name: string, pausedAt: number | null }, runs: LaneRun[], plans: LanePlan[] }

/** GET /api/dashboard. One answer, so that all numbers are from one moment. */
export interface DashboardAnswer extends Read {
  hasModel: boolean, hasProject: boolean
  /** Since when there is a project. */
  since: number | null
  /** Midnight, the next midnight and the clock of the server, in the time zone of the limits. */
  day: { start: number, end: number, now: number, timeZone: string }
  questions: QuestionInfo[], paused: PausedSchedule[]
  working: { now: number, waiting: number, atOnce: number }
  finished: Week, stopped: Week
  spent: {
    today: Cost, limitMicros: number, /** Nothing new starts: a task asks because of the limit of the day, or it is used up. */ reached: boolean
    /** What yesterday had cost at this time of the day. Null on the first day. */
    yesterdayByNow: Cost | null
    /** The last 14 days, today last. */
    days: (Cost & { day: string })[]
  }
  /** The next lists are short. `total` says how many there are. */
  live: { total: number, list: HomeTask[] }
  projects: { total: number, list: DashProject[] }
  agents: { total: number, list: DashAgent[] }
  coming: { total: number, list: { id: string, title: string, at: number, agent: { id: string, name: string } | null, project: { id: string, name: string } }[] }
  recent: { total: number, list: (HomeTask & { file: { versionId: string, path: string } | null })[] }
  problems: { total: number, list: Problem[] }
  /** All agents that worked today or still will. When there are many, those that work come first. `agents`: how many there are at all. */
  lanes: { agents: number, list: Lane[] }
}
