// The company: who works here, what each one is, and what it did today and this week.
import type { AgentAnswer, AgentLine, AgentsAnswer, AgentVersionAnswer, BackupInfo, RunState, TaskState } from '../api-types.ts'
import { copywriter, originalOf } from '../agents/first.ts'
import { differences, fieldsOf, hasWorked, mustAgent, mustVersion, versionsOf, type AgentRow } from '../engine/agents.ts'
import { modelName } from '../engine/backup.ts'
import type { Engine } from '../engine/engine.ts'
import { dayOf, getLimits, startOfDay, used } from '../engine/limits.ts'
import { guideFor } from '../engine/runner.ts'
import { alwaysOf, MAX_ALWAYS, OPEN_SKILL } from '../engine/skills.ts'
import { OWN_TOOLS, TOOLS } from '../engine/tools.ts'
import type { Models } from '../models/store.ts'
import { mayUse } from '../plugins/access.ts'
import { pluginsWithTools } from '../plugins/installed.ts'
import { fullName } from '../plugins/tools/names.ts'
import { startOfWeek } from './settings.ts'
import { hasSkills, skillsFor } from './skills.ts'

const LAST_RUNS = 20

interface RunRow {
  runId: string; agentId: string; taskId: string; threadId: string; projectId: string; title: string; state: RunState; startedAt: number; endedAt: number | null
  used_ms: number; marked_at: number | null; version: number | null; tokens: number; tokensIn: number; tokensOut: number; calls: number
}
/** A turn of the coordinator has a thread that no list shows. It belongs to the project chat. */
export const THREAD = 'case when h.hidden=1 then p.chat_thread_id else h.id end'
const RUNS = `select r.id runId, t.agent_id agentId, t.id taskId, ${THREAD} threadId, t.project_id projectId, t.title, r.state, r.started_at startedAt, r.ended_at endedAt,
    r.used_ms, r.marked_at, v.nr version, coalesce(sum(s.tokens),0) tokens, coalesce(sum(s.tokens_in),0) tokensIn, coalesce(sum(s.tokens_out),0) tokensOut, count(s.id) calls
  from run r join task t on t.id=r.task_id join thread h on h.id=t.thread_id join project p on p.id=t.project_id
    left join agent_version v on v.id=t.agent_version_id left join spend s on s.task_id=t.id and s.run_id=r.id and s.refused is null`

const sum = <T>(rows: readonly T[], of: (row: T) => number): number => rows.reduce((n, r) => n + of(r), 0)
const isSpecial = (a: AgentRow): boolean => a.builtin === 'coordinator' || a.builtin === 'designer'

export function agentPages(engine: Engine, models: Models) {
  const { store } = engine

  /** With the part that runs now, but only while this server really works on it. */
  const msOf = (r: RunRow): number => r.used_ms + (r.marked_at !== null && engine.isLive(r.runId) ? Math.max(0, store.now() - r.marked_at) : 0)

  /** Every run that started this week, which begins on Monday. A run counts where it started. */
  function thisWeek() {
    const { timeZone } = getLimits(store)
    const now = store.now()
    const today = dayOf(now, timeZone)
    return {
      day: { start: startOfDay(today, timeZone), now, timeZone },
      runs: store.all<RunRow>(`${RUNS} where r.started_at>=? group by r.id order by r.started_at, r.rowid`, startOfWeek(store)),
    }
  }

  function modelOf(a: AgentRow): AgentLine['model'] {
    const name = store.get<{ name: string }>('select name from model where id=?', a.model_id ?? models.defaultId())?.name
    return name === undefined ? null : { name, own: a.model_id !== null }
  }

  function backupOf(id: string): BackupInfo & { backupName: string | null } {
    const backup = models.backupOf(id)
    return { ...backup, backupName: backup.backupNow === null ? null : modelName(store, backup.backupNow) }
  }

  /** The newest open task, but one that works comes first. */
  function nowOf(a: AgentRow): AgentLine['now'] {
    const t = store.get<{ taskId: string; threadId: string; projectId: string; title: string; state: TaskState; limitMs: number }>(
      `select t.id taskId, ${THREAD} threadId, t.project_id projectId, t.title, t.state, t.limit_ms limitMs from task t join thread h on h.id=t.thread_id join project p on p.id=t.project_id
       where t.agent_id=? and t.state not in ('done','stopped') order by t.state='working' desc, t.created_at desc, t.rowid desc limit 1`, a.id)
    if (!t) return null
    const run = store.get<{ id: string; marked_at: number | null }>(`select id, marked_at from run where task_id=? and state in ('queued','working')`, t.taskId)
    return { ...t, runId: run?.id ?? null, runningSince: run && engine.isLive(run.id) ? run.marked_at : null, usedMs: used(store, t.taskId).ms }
  }

  const pluginsOf = (a: AgentRow) => isSpecial(a) ? [] : [
    ...engine.plugins.map(p => p.manifest(store)),
    ...pluginsWithTools(store).map(p => ({ id: p.id, name: p.facts.name, tools: p.facts.tools.map(t => ({ name: fullName(p.id, t.name) })) })),
  ].map(manifest => ({ manifest, allowed: mayUse(store, manifest.id, a.id) }))

  function lineOf(a: AgentRow, { day, runs }: ReturnType<typeof thisWeek>): AgentLine {
    const mine = runs.filter(r => r.agentId === a.id)
    return {
      id: a.id, name: a.name, about: a.about, builtin: a.builtin, department: a.department, paused: a.paused_at !== null, version: a.version,
      model: modelOf(a), now: nowOf(a),
      tools: [...OWN_TOOLS[a.builtin ?? ''] ?? TOOLS, ...(hasSkills(store, a.id) ? [OPEN_SKILL] : []), ...pluginsOf(a).filter(p => p.allowed).flatMap(p => p.manifest.tools.map(t => t.name))],
      usedTodayMs: sum(mine.filter(r => r.startedAt >= day.start), msOf), weekMs: sum(mine, msOf), runsWeek: mine.length, tokensWeek: sum(mine, r => r.tokens),
    }
  }

  return {
    agents: (): AgentsAnswer => store.read(() => {
      const week = thisWeek()
      const agents = store.all<AgentRow>(`select * from agent order by builtin is 'coordinator' desc, created_at, rowid`).map(a => lineOf(a, week))
      return {
        summary: {
          agents: agents.length, atOnce: getLimits(store).atOnce, weekMs: sum(week.runs, msOf), weekTokens: sum(week.runs, r => r.tokens),
          working: store.all<{ id: string }>(`select id from run where state='working'`).filter(r => engine.isLive(r.id)).length,
        },
        agents,
        departments: [...new Set(agents.map(a => a.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en')),
        runsToday: week.runs.filter(r => r.startedAt >= week.day.start).map(({ agentId, runId, taskId, threadId, projectId, title, state, startedAt, endedAt }) =>
          ({ agentId, runId, taskId, threadId, projectId, title, state, startedAt, endedAt })),
        day: week.day, template: copywriter(),
      }
    }),

    agent: (id: string): AgentAnswer => store.read(() => {
      const a = mustAgent(store, id)
      const { prompt, maxOutputTokens, limits } = fieldsOf(a)
      const original = originalOf(a.builtin)
      const { runMs, runTokens, runMicros } = getLimits(store)
      const versions = versionsOf(store, id)
      const people = new Map(store.all<{ id: string; name: string }>('select id, name from person').map(p => [p.id, p.name]))
      return {
        agent: {
          ...lineOf(a, thisWeek()), prompt, maxOutputTokens, limits, added: guideFor(a.builtin), ...backupOf(id),
          limitsForAll: { ms: runMs, tokens: runTokens, micros: runMicros },
          can: { pause: a.builtin !== 'coordinator', remove: a.builtin === null && !hasWorked(store, id), copy: !isSpecial(a), restoreOriginal: original !== undefined, plugins: !isSpecial(a), skills: a.builtin !== 'coordinator' },
          isOriginal: original !== undefined && original.prompt === prompt && original.maxOutputTokens === maxOutputTokens,
          versions: versions.map((v, i) => ({
            nr: v.nr, createdAt: v.created_at, by: v.person_id === null ? null : people.get(v.person_id) ?? null,
            changed: versions[i + 1] ? differences(fieldsOf(versions[i + 1]!), fieldsOf(v)) : [],
          })),
          plugins: pluginsOf(a).map(p => ({ id: p.manifest.id, name: p.manifest.name, allowed: p.allowed })),
          skills: a.builtin === 'coordinator' ? [] : skillsFor(store, id),
          always: { used: alwaysOf(store, id), max: MAX_ALWAYS },
          runs: store.all<RunRow>(`${RUNS} where t.agent_id=? and r.started_at is not null group by r.id order by r.started_at desc, r.rowid desc limit ?`, id, LAST_RUNS)
            .map(r => ({ runId: r.runId, taskId: r.taskId, threadId: r.threadId, projectId: r.projectId, title: r.title, state: r.state, startedAt: r.startedAt, ms: msOf(r), tokensIn: r.tokensIn, tokensOut: r.tokensOut, calls: r.calls, version: r.version })),
        },
      }
    }),

    version: (id: string, nr: number): AgentVersionAnswer => store.read(() => {
      mustAgent(store, id)
      const v = mustVersion(store, id, nr)
      return { version: { nr: v.nr, createdAt: v.created_at, ...fieldsOf(v) } }
    }),
  }
}
