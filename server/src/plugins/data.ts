// What Corpo answers to the page of a plugin. The app asks for it with the session of the owner, and every call is checked here.
import * as z from 'zod'
import type { PluginSchedulesData } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { isTimeZone } from '../engine/limits.ts'
import { nextPlanned, type ScheduleRow } from '../engine/schedules.ts'
import { id, requestId } from '../http/input.ts'
import { Problem } from '../http/problem.ts'
import { runsOf } from '../views/schedules.ts'
import { briefList, mustBrief, saveBriefMark, saveStoryMark } from './feeds/briefs.ts'
import { mayAsk, type Installed } from './installed.ts'
import { permissionFor, type DataTool } from './permissions.ts'

/** Of one answer, in bytes. */
const MAX_ANSWER = 1_000_000

interface Caller { engine: Engine; plugin: Installed; person: string | null }
const tool = <T extends z.ZodType>(args: T, run: (caller: Caller, args: z.infer<T>) => object & { asOf: string }) => ({ run: (caller: Caller, input: unknown) => run(caller, args.parse(input)) })
// The mark must be there: null takes it back, and a missing one is a mistake.
const briefMark = z.enum(['useful', 'not useful']).nullable()
const storyMark = z.enum(['more', 'less']).nullable()

const TOOLS: Record<DataTool, ReturnType<typeof tool>> = {
  list_briefs: tool(z.strictObject({ projectId: id.optional(), after: id.optional(), limit: z.int().min(1).max(100).default(30) }), ({ engine: { store } }, { projectId, after, limit }) =>
    store.read(() => briefList(store, { projectId: projectId ?? null, after: after ?? null, limit }))),
  get_brief: tool(z.strictObject({ id }), ({ engine: { store } }, args) => store.read(() => ({ brief: mustBrief(store, args.id) }))),
  mark_brief: tool(z.strictObject({ requestId, id, mark: briefMark }), ({ engine: { store }, person }, a) => saveBriefMark(store, a.requestId, person, a.id, a.mark)),
  mark_story: tool(z.strictObject({ requestId, id, nr: z.int().positive(), mark: storyMark }), ({ engine: { store }, person }, a) => saveStoryMark(store, a.requestId, person, a.id, a.nr, a.mark)),
  my_schedules: tool(z.strictObject({}), ({ engine, plugin }) => engine.store.read(() => mySchedules(engine, plugin.id))),
}

/** Without instructions and costs, which are nothing for a plugin. */
function mySchedules(engine: Engine, pluginId: string): PluginSchedulesData {
  const { store } = engine
  const rows = store.all<ScheduleRow & { project: string }>(
    `select s.*, p.name project from schedule s join project p on p.id=s.project_id where s.removed_at is null and exists(
       select 1 from plugin_skill l join skill k on k.id=l.skill_id and k.removed_at is null join agent_skill a on a.skill_id=k.id and a."on"=1 where l.plugin_id=? and a.agent_id=s.agent_id) order by s.rowid`, pluginId)
  return {
    schedules: rows.map(s => {
      const [last] = runsOf(engine, s.id, 1)
      return {
        id: s.id, projectId: s.project_id, projectName: s.project, title: s.title, state: s.paused_at !== null ? 'paused' : s.on_since !== null ? 'on' : 'off',
        nextAt: isTimeZone(s.time_zone) ? nextPlanned(store, s) : null,
        lastRun: last ? { result: last.result, plannedAt: last.plannedAt, startedAt: last.startedAt, lateMs: last.plannedAt === null || last.startedAt === null ? null : last.startedAt - last.plannedAt, threadId: last.task?.threadId ?? null } : null,
      }
    }),
  }
}

/** Refuses a tool that does not exist, and one that the owner did not allow, with different errors. */
export function callTool(caller: Caller, name: string, args: unknown): { result: unknown; asOf: string } {
  const permission = permissionFor(name)
  if (!permission) throw new Problem(404, 'unknown_tool', 'Corpo has nothing with this name for a plugin.')
  if (!mayAsk(caller.plugin, permission)) throw new Problem(403, 'not_allowed', `You did not allow this plugin to do that: ${permission}.`)
  const { asOf, ...result } = TOOLS[name as DataTool].run(caller, args)
  if (Buffer.byteLength(JSON.stringify(result)) > MAX_ANSWER) throw new Problem(413, 'too_large', 'The answer is larger than 1 MB. Ask for less at once.')
  return { result, asOf }
}
