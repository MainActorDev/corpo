import { span } from '@web/state/format'
import { now } from '@web/state/clock'
import { scheduleAt } from '@web/state/schedules'
import type { DashboardAnswer, LanePlan, LaneRun } from '../missing'
import { clockOf, costWord } from '../words'

// What the lanes and the list of a phone say about one run or one start.
export type Kind = 'done' | 'working' | 'asked' | 'stopped' | 'planned' | 'turn'
export const kinds: Record<Kind, { word: string, look: string }> = {
  done: { word: 'Done', look: 'bg-ok/75' },
  working: { word: 'Working', look: 'bg-primary' },
  asked: { word: 'Asked you', look: 'bg-ask' },
  stopped: { word: 'Stopped', look: 'border-2 border-bad bg-bad/25' },
  planned: { word: 'Starts later', look: 'border border-dashed border-foreground/60' },
  turn: { word: 'Read the chat', look: 'bg-foreground/50' },
}
export interface Item { key: string, kind: Kind, title: string, agent: string, project: string, to: string, start: number, end: number | null, time: string, cost: string }
export const itemOfRun = (r: LaneRun, agent: string): Item => ({
  key: r.id, kind: r.threadId === null && r.state === 'done' ? 'turn' : r.state === 'queued' ? 'working' : r.state, title: r.title, agent, project: r.project.name, to: `/projects/${r.project.id}${r.threadId ? `/${r.threadId}` : ''}`,
  start: r.startedAt, end: r.endedAt, time: `${clockOf(r.startedAt)} to ${r.endedAt ? clockOf(r.endedAt) : 'now'}, ${span((r.endedAt ?? now.value) - r.startedAt)}`, cost: costWord(r.cost),
})
export const itemOfPlan = (p: LanePlan, agent: string): Item => ({ key: `${p.id}-plan`, kind: 'planned', title: p.title, agent, project: p.project.name, to: scheduleAt(p.project.id, p.id), start: p.at, end: null, time: `starts at ${clockOf(p.at)}`, cost: '' })
export const lanesOf = (d: DashboardAnswer) => d.lanes.list.map(l => ({ ...l, items: [...l.runs.map(r => itemOfRun(r, l.agent.name)), ...l.plans.map(p => itemOfPlan(p, l.agent.name))] }))
