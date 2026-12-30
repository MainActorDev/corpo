// The requests of a project: what was decided, why, and who worked on it.
import type { DecidedInfo, FileInfo, RequestInfo, RequestsAnswer, StepTaskInfo, TaskState } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { OwnerError } from '../engine/errors.ts'
import { decisionsOf, stateOfRequest, type HandoffRow, type RequestRow } from '../engine/requests.ts'
import { agentOf } from './tasks.ts'

/** The files that a task was given when it started. */
const givenTo = (store: Store, taskId: string): FileInfo[] => store.all<Omit<FileInfo, 'untrusted'> & { untrusted: number }>(
  `select v.id versionId, f.path, v.version, v.size, v.created_at createdAt, v.untrusted from task_input i join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id
   where i.task_id=? order by f.path, v.version`, taskId).map(f => ({ ...f, untrusted: f.untrusted === 1 }))

const tasksOf = (store: Store, stepId: string): StepTaskInfo[] =>
  store.all<{ taskId: string; threadId: string; title: string; state: TaskState; agent_id: string }>('select id taskId, thread_id threadId, title, state, agent_id from task where step_id=? order by rowid', stepId)
    .map(({ agent_id, ...t }) => ({ ...t, agent: agentOf(store, agent_id), given: givenTo(store, t.taskId) }))

function decided(store: Store, d: HandoffRow): DecidedInfo {
  return {
    id: d.id, nr: d.nr, kind: d.kind, text: d.text, at: d.created_at, postId: d.post_id, endedAt: d.ended_at,
    untrusted: d.turn_id !== null && store.get('select 1 from task where id=? and untrusted=1', d.turn_id) !== undefined,
    tasks: d.kind === 'step' ? tasksOf(store, d.id) : [],
  }
}

function infoOf(store: Store, r: RequestRow): RequestInfo {
  const turn = store.get<{ taskId: string; state: TaskState }>(`select id taskId, state from task where request_id=? and routing=1 and state not in ('done','stopped')`, r.id)
  return {
    id: r.id, state: stateOfRequest(store, r), createdAt: r.created_at, updatedAt: r.updated_at, turn: turn ?? null, maxDecisions: r.max_decisions,
    posts: store.all<{ id: string; text: string; createdAt: number }>('select id, text, created_at createdAt from post where request_id=? order by created_at, rowid', r.id),
    decisions: decisionsOf(store, r.id).map(d => decided(store, d)),
  }
}

export function requestsOf(store: Store, projectId: string): RequestsAnswer {
  return store.read(() => {
    if (!store.get('select 1 from project where id=?', projectId)) throw new OwnerError('not_found', 'There is no such project.')
    return { requests: store.all<RequestRow>('select * from work_request where project_id=? order by created_at, rowid', projectId).map(r => infoOf(store, r)) }
  })
}
