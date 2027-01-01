// What the pages of this sketch work out from the answers of the API. All of it can move to web/src/state as it is.
import { computed, effectScope, onScopeDispose, shallowReactive, watch, type EffectScope } from 'vue'
import type { BriefInfo, BriefMark, BriefsAnswer, FilesAnswer, ProjectAnswer, ProjectsAnswer, Read, ScheduleInfo, ScheduleRunInfo, SchedulesAnswer, SkillsAnswer, StoryMark, TaskInfo } from '../../../server/src/api-types.ts'
import type { State } from '@web/parts/states'
import { now, serverNow } from '@web/state/clock'
import { dayName, dayOf, money, when } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { amount } from '@web/state/models'

/** The same question for each project. An answer that is not there yet is left out. */
function useEach<T extends Read>(ids: () => string[], url: (id: string) => string) {
  const all = shallowReactive(new Map<string, { scope: EffectScope, answer: ReturnType<typeof useAnswer<T>> }>())
  watch(() => ids().join(' '), () => {
    const wanted = ids()
    for (const [id, x] of all) if (!wanted.includes(id)) { x.scope.stop(); all.delete(id) }
    for (const id of wanted) if (!all.has(id)) { const scope = effectScope(true); all.set(id, { scope, answer: scope.run(() => useAnswer<T>(url(id)))! }) }
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => all.forEach(x => x.scope.stop()))
  return (id: string): T | null => all.get(id)?.answer.data ?? null
}

// Schedules

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const weekdays: readonly (readonly [number, string])[] = DAYS.map((d, i) => [i + 1, d])
/** "Every day", "Monday to Friday" or "Monday, Thursday". */
export function daysWord(days: readonly number[]): string {
  const d = [...days].sort()
  if (d.length === 7) return 'Every day'
  if (d.length > 2 && d.at(-1)! - d[0]! === d.length - 1) return `${DAYS[d[0]! - 1]} to ${DAYS[d.at(-1)! - 1]}`
  return d.map(n => DAYS[n - 1]).join(', ')
}
export const zoneWord = (zone: string): string => zone.replaceAll('_', ' ')
export const planWord = (s: { days: number[], time: string }): string => `${daysWord(s.days)} at ${s.time}`
export const runOpen = (s: ScheduleInfo): ScheduleRunInfo | undefined => s.runs.find(r => r.result === 'open')

const MIN = 60_000
/** "2 h 10 min" */
export function hoursWord(ms: number): string {
  const min = Math.round(ms / MIN)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}
/** The check runs every minute, so a few minutes say nothing. After that Corpo was not running: nothing else makes a start late. */
export function lateWord(r: ScheduleRunInfo | undefined): string {
  const late = r?.startedAt && r.plannedAt ? r.startedAt - r.plannedAt : 0
  return late >= 5 * MIN ? `Started ${hoursWord(late)} late, because Corpo was not running` : ''
}
export function resultOf(r: ScheduleRunInfo): { status: State, word: string } {
  if (r.result === 'open') return r.task?.state === 'needs_you' ? { status: 'needs', word: 'Needs you' } : r.task?.state === 'working' ? { status: 'working', word: 'Working' } : { status: 'queued', word: 'Starts next' }
  return r.result === 'done' ? { status: 'done', word: 'Done' } : { status: 'halted', word: { 'stopped': 'Stopped', 'left out': 'Left out', 'not started': 'Not started' }[r.result] }
}
export const timeUsed = (t: { used: { ms: number }, runningSince: number | null }): number => t.used.ms + (t.runningSince === null ? 0 : Math.max(0, now.value - t.runningSince))
export const costOf = (u: TaskInfo['used']): string => amount(u.costMicros, u.measured, money)
export const scheduleTouches = (project: string): string[] => [`/api/projects/${project}/schedules`, `/api/projects/${project}`, '/api/projects', '/api/agents']
/** The day of a run, or when it was started by hand. */
export const runDay = (r: ScheduleRunInfo): string => r.day ? dayName(r.day) : `By hand, ${r.startedAt ? when(r.startedAt) : ''}`

// Briefs

export const briefMarks: readonly (readonly [BriefMark, string])[] = [['useful', 'Useful'], ['not useful', 'Not useful']]
export const storyMarks: readonly (readonly [StoryMark, string])[] = [['more', 'More like this'], ['less', 'Less of this']]
export const markWord = (m: BriefMark | null): string => m === 'useful' ? 'Useful' : m === 'not useful' ? 'Not useful' : 'No mark'
/** Saturday, 2 January. A day of the API has no time zone, so it is read as noon of this browser. */
export const longDay = (iso: string): string => dayOf(Date.parse(`${iso}T12:00:00`))
export const storiesWord = (n: number): string => n === 0 ? 'No stories' : n === 1 ? '1 story' : `${n} stories`
/** 350 words are 2 minutes, as in the plan of the brief. */
export function minutesToRead(b: BriefInfo): number {
  const text = [b.title, b.intro, ...b.stories.flatMap(s => [s.title, s.text, s.why])].join(' ')
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 175))
}
/** Only an address of the web becomes a link. What else may stand there comes from strangers. */
export function siteOf(address: string): { href: string, site: string } | null {
  try {
    const u = new URL(address)
    return u.protocol === 'https:' || u.protocol === 'http:' ? { href: u.href, site: u.host.replace(/^www\./, '') } : null
  } catch { return null }
}

/** What stands in the place of today. */
export type TodayKind = 'brief' | 'live' | 'asks' | 'paused' | 'failed' | 'next' | 'off' | 'none'
export interface Slot {
  project: { id: string, name: string }
  /** Newest first. */
  briefs: BriefInfo[]
  schedule: ScheduleInfo | null
  kind: TodayKind
  /** The newest run of today, when there is one. */
  run: ScheduleRunInfo | null
  today: BriefInfo | null
}
const dayIn = (at: number, zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
function slotOf(project: Slot['project'], briefs: BriefInfo[], schedule: ScheduleInfo | null): Slot {
  const zone = schedule?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const iso = dayIn(Math.max(now.value, serverNow()), zone)
  const today = briefs.find(b => b.day === iso) ?? null
  const run = schedule?.runs.find(r => (r.day ?? dayIn(r.startedAt ?? 0, zone)) === iso) ?? null
  const open = schedule ? runOpen(schedule) : undefined
  const kind: TodayKind = today ? 'brief' : open ? open.task?.state === 'needs_you' ? 'asks' : 'live' : schedule?.paused ? 'paused' : run ? 'failed' : !schedule ? 'none' : schedule.nextAt ? 'next' : 'off'
  return { project, briefs, schedule, kind, run: open ?? run, today }
}

/** Every project with its briefs and the schedule that makes them. A schedule makes briefs when its agent uses the skill. */
export function useNews() {
  const projects = useAnswer<ProjectsAnswer>('/api/projects')
  const skills = useAnswer<SkillsAnswer>('/api/skills')
  const ids = () => projects.data?.projects.map(p => p.id) ?? []
  const briefs = useEach<BriefsAnswer>(ids, id => `/api/projects/${id}/briefs`)
  const schedules = useEach<SchedulesAnswer>(ids, id => `/api/projects/${id}/schedules`)
  const writers = computed(() => skills.data?.skills.find(s => s.name === 'morning-brief')?.agents ?? [])
  const ready = computed(() => !!projects.data && !!skills.data && ids().every(id => briefs(id) && schedules(id)))
  const all = computed(() => !ready.value ? [] : projects.data!.projects.flatMap(p => schedules(p.id)!.schedules.map(s => ({ project: { id: p.id, name: p.name }, schedule: s }))))
  /** The API does not say it. The agent has the skill, or the words of the schedule name it. */
  const makesBriefs = (s: ScheduleInfo) => writers.value.some(a => a.id === s.agentId) || s.instructions.includes('morning-brief')
  const slots = computed((): Slot[] => !ready.value ? [] : projects.data!.projects.flatMap(p => {
    const list = briefs(p.id)!.briefs
    const own = schedules(p.id)!.schedules.find(makesBriefs) ?? null
    return list.length || own ? [slotOf({ id: p.id, name: p.name }, list, own)] : []
  }))
  const paused = computed(() => all.value.filter(x => x.schedule.paused))
  return { projects, ready, all, slots, paused, writers, makesBriefs, problem: computed(() => projects.problem ?? skills.problem) }
}
export type Paused = ReturnType<typeof useNews>['paused']['value'][number]

/** The tasks of all projects for Home. The threads of briefs are left out of the finished ones, because the briefs stand above. */
export function useWork() {
  const projects = useAnswer<ProjectsAnswer>('/api/projects')
  const ids = () => projects.data?.projects.map(p => p.id) ?? []
  const abouts = useEach<ProjectAnswer>(ids, id => `/api/projects/${id}`)
  const files = useEach<FilesAnswer>(ids, id => `/api/projects/${id}/files`)
  const briefs = useEach<BriefsAnswer>(ids, id => `/api/projects/${id}/briefs`)
  const tasks = computed(() => ids().flatMap(id => abouts(id)?.threads.flatMap(t => t.task ? [{ ...t, task: t.task, project: abouts(id)!.project }] : []) ?? []))
  const live = computed(() => tasks.value.filter(t => t.task.state === 'working' || t.task.state === 'queued'))
  const finished = computed(() => tasks.value.filter(t => t.task.state === 'done' && !briefs(t.project.id)?.briefs.some(b => b.threadId === t.id)).sort((a, b) => b.task.updatedAt - a.task.updatedAt).slice(0, 5)
    .map(t => ({ ...t, files: files(t.project.id)?.files.filter(f => f.versions.at(-1)!.threadId === t.id).map(f => ({ path: f.path, ...f.versions.at(-1)! })) ?? [] })))
  return { ready: computed(() => !!projects.data && ids().every(id => abouts(id) && files(id) && briefs(id))), live, finished }
}
