// A task and its agent, as every page shows them.
import type { AgentInfo, TaskInfo, TaskState } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { openSwitch } from '../engine/backup.ts'
import type { Engine } from '../engine/engine.ts'
import { measuredInTask, used } from '../engine/limits.ts'
import type { Task } from '../engine/state.ts'
import { MODEL_OF_AGENT } from '../models/store.ts'
import { unpricedAgent } from './settings.ts'

export type TaskRow = Task & { created_at: number; updated_at: number }

export const agentOf = (store: Store, id: string): AgentInfo => store.get<AgentInfo>(`select a.id, a.name, ${MODEL_OF_AGENT} model from agent a where a.id=?`, id)!
export const taskOf = (store: Store, id: string): TaskRow => store.get<TaskRow>('select * from task where id=?', id)!

export function taskInfo(engine: Engine, t: TaskRow): TaskInfo {
  const { store } = engine
  const { ms, tokens, micros } = used(store, t.id)
  const run = store.get<{ id: string; marked_at: number | null }>(`select id, marked_at from run where task_id=? and state='working'`, t.id)
  const on = openSwitch(store, t.id)
  return {
    id: t.id, threadId: t.thread_id, title: t.title, state: t.state, agent: agentOf(store, t.agent_id),
    waitsFor: store.all<{ taskId: string; threadId: string; title: string; state: TaskState; arrived: number }>(
      `select f.id taskId, f.thread_id threadId, f.title, f.state, i.arrived_at is not null arrived
       from task_input i join task f on f.id=i.from_task_id where i.task_id=? and i.file_version_id is null order by i.rowid`, t.id).map(w => ({ ...w, arrived: w.arrived === 1 })),
    used: { ms, tokens, costMicros: micros, measured: measuredInTask(store, t.id, unpricedAgent(store, t.agent_id)) },
    limit: { ms: t.limit_ms, tokens: t.limit_tokens, costMicros: t.limit_micros },
    runningSince: run && engine.isLive(run.id) ? run.marked_at : null,
    waitsForCamera: store.get(`select 1 from look where task_id=? and state='open'`, t.id) !== undefined,
    backup: on ? { model: on.to_name, first: on.from_name, reason: on.reason, since: on.at } : null,
    requestId: t.request_id, decisionId: t.step_id,
    createdAt: t.created_at, updatedAt: t.updated_at,
  }
}
