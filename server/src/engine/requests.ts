// A request is what the owner wants, in his posts, with every decision and task that follows from it. A decision that starts
// agents is a step. When all tasks of a step have ended, the coordinator gets one turn. That turn is saved in the same
// transaction as the end of the last task, so a crash can neither lose nor double it.
import { newId, type Store } from '../db/store.ts'
import { hasCoordinator, nextTurn, sayInChat } from './coordinator.ts'
import { endRun } from './queue.ts'
import { stopTask } from './questions.ts'
import { getTask, setTaskState } from './state.ts'

/** Decisions in one request before the owner is asked, and how many more he gives with "Go on". */
export const MAX_DECISIONS = 8

/** "waiting": something in it needs the owner. That follows from its tasks, so it is not stored. */
export type RequestState = 'open' | 'waiting' | 'finished' | 'stopped'
export interface RequestRow { id: string; project_id: string; state: 'open' | 'finished' | 'stopped'; max_decisions: number; created_at: number; updated_at: number }
/**
 * One decision. For kind "step", `ended_at` is set when its last task has ended, and `read_by` is the turn that gets the
 * results. `turn_id` is empty only for work that no coordinator started.
 */
export interface HandoffRow { id: string; request_id: string; nr: number; turn_id: string | null; kind: 'step' | 'finish' | 'ask'; text: string; post_id: string | null; created_at: number; ended_at: number | null; read_by: string | null }

export const requestOf = (store: Store, taskId: string): string | null => store.get<{ id: string | null }>('select request_id id from task where id=?', taskId)!.id
export const getRequest = (store: Store, id: string): RequestRow | undefined => store.get<RequestRow>('select * from work_request where id=?', id)
export const decisionsOf = (store: Store, requestId: string): HandoffRow[] => store.all<HandoffRow>('select * from handoff where request_id=? order by nr', requestId)

const hasOpenTask = (store: Store, requestId: string, except = ''): boolean =>
  store.get(`select 1 from task where request_id=? and id<>? and state not in ('done','stopped')`, requestId, except) !== undefined

/** Something in it still brings a turn: an open task, or a step that ended while another turn was open and that nobody has read. */
const goesOn = (store: Store, requestId: string, except = ''): boolean => hasOpenTask(store, requestId, except)
  || store.get(`select 1 from handoff where request_id=? and kind='step' and turn_id is not null and ended_at is not null and read_by is null`, requestId) !== undefined

export function stateOfRequest(store: Store, r: RequestRow): RequestState {
  if (r.state !== 'open') return r.state
  return store.get(`select 1 from task where request_id=? and state='needs_you'`, r.id) ? 'waiting' : 'open'
}

/** Only inside write(). */
export function makeRequest(store: Store, projectId: string): string {
  const id = newId()
  const now = store.now()
  store.run(`insert into work_request(id,project_id,state,max_decisions,created_at,updated_at) values(?,?,'open',?,?,?)`, id, projectId, MAX_DECISIONS, now, now)
  store.event('request.created', { projectId }, { request: id })
  return id
}

export function setRequest(store: Store, id: string, state: RequestRow['state']): void {
  const r = getRequest(store, id)!
  if (r.state === state) return
  store.run('update work_request set state=?, updated_at=? where id=?', state, store.now(), id)
  store.event('request.state', { projectId: r.project_id }, { request: id, from: r.state, to: state })
}

/** A question to the owner does not count: he is in the loop then anyway. */
export const isAtLimit = (store: Store, requestId: string): boolean =>
  store.get<{ n: number }>(`select count(*) n from handoff where request_id=? and kind<>'ask' and turn_id is not null`, requestId)!.n >= getRequest(store, requestId)!.max_decisions

/** Writes down what a turn decided; only inside write(). */
export function recordDecision(store: Store, turnId: string, kind: HandoffRow['kind'], text: string, postId: string | null = null): string {
  const requestId = requestOf(store, turnId)!
  const id = newId()
  store.run('insert into handoff(id,request_id,nr,turn_id,kind,text,post_id,created_at) values(?,?,(select coalesce(max(nr),0)+1 from handoff where request_id=?),?,?,?,?,?)',
    id, requestId, requestId, turnId, kind, text, postId, store.now())
  store.event('request.decided', { taskId: turnId }, { request: requestId, decision: id, kind })
  return id
}

/** The owner's new words are about something else: they and this turn get a request of their own. The results that this turn was going to read wait for the next one. */
export function moveToNewRequest(store: Store, turnId: string): void {
  const id = makeRequest(store, getTask(store, turnId).project_id)
  store.run('update handoff set read_by=null where read_by=?', turnId)
  store.run('update task set request_id=? where id=?', id, turnId)
  store.run('update post set request_id=? where task_id=?', id, turnId)
}

/** The request is finished, unless something in it still brings another turn. */
export function finishRequest(store: Store, turnId: string): void {
  const id = requestOf(store, turnId)!
  if (!goesOn(store, id, turnId)) setRequest(store, id, 'finished')
}

/** Called in the transaction that ends a task. The last one of a step brings the coordinator's turn. */
export function taskEnded(store: Store, taskId: string): void {
  const { step_id: stepId, project_id: projectId } = store.get<{ step_id: string | null; project_id: string }>('select step_id, project_id from task where id=?', taskId)!
  if (!stepId || store.get(`select 1 from task where step_id=? and state not in ('done','stopped')`, stepId)) return
  if (store.run('update handoff set ended_at=? where id=? and ended_at is null', store.now(), stepId) === 0) return
  const step = store.get<HandoffRow>('select * from handoff where id=?', stepId)!
  store.event('request.step_ended', { taskId }, { request: step.request_id, decision: stepId })
  // Work that no coordinator started ends without one.
  if (step.turn_id === null) {
    if (getRequest(store, step.request_id)!.state === 'open' && !hasOpenTask(store, step.request_id)) setRequest(store, step.request_id, 'finished')
  } else nextTurn(store, projectId)
}

/** The owner stopped a turn. What still works goes on and brings another turn at its end; without that nobody goes on. */
export function turnStopped(store: Store, turnId: string): void {
  const id = requestOf(store, turnId)
  if (id && getRequest(store, id)!.state === 'open' && !goesOn(store, id)) setRequest(store, id, 'stopped')
}

/** Stops the request with all its open tasks; only inside write(). No turn comes for it any more. Returns false when it had already ended. */
export function stopRequest(store: Store, requestId: string): boolean {
  const r = getRequest(store, requestId)!
  if (r.state !== 'open') return false
  // First, so that the end of its tasks brings no turn.
  setRequest(store, requestId, 'stopped')
  for (const { id } of store.all<{ id: string }>(`select id from task where request_id=? and state not in ('done','stopped') order by routing, rowid`, requestId)) stopTask(store, id)
  if (hasCoordinator(store)) sayInChat(store, r.project_id, 'You stopped this request, with everything that was still open in it.')
  nextTurn(store, r.project_id)
  return true
}

/** Whether the coordinator has already started a step from the results that this task is a part of. */
export const wentOn = (store: Store, taskId: string): boolean => store.get(
  `select 1 from task t join handoff s on s.id=t.step_id join handoff n on n.turn_id=s.read_by and n.kind='step' where t.id=?`, taskId) !== undefined

/** A task of an ended step is open again, so the turn that was going to read the step is cancelled. The owner's words in it wait for the next one. */
export function reopenStep(store: Store, taskId: string): void {
  const step = store.get<HandoffRow>('select s.* from handoff s join task t on t.step_id=s.id where t.id=?', taskId)
  if (!step) return
  const turn = step.read_by === null ? undefined : getTask(store, step.read_by)
  store.run('update handoff set ended_at=null, read_by=null where id=?', step.id)
  setRequest(store, step.request_id, 'open')
  store.event('request.step_opened', { taskId }, { request: step.request_id, decision: step.id })
  if (!turn || turn.state === 'done' || turn.state === 'stopped') return
  store.run('update handoff set read_by=null where read_by=?', turn.id)
  store.run('update post set task_id=null, delivered_seq=null, unrouted=1 where task_id=?', turn.id)
  setTaskState(store, turn.id, 'stopped', 'engine')
  for (const { id } of store.all<{ id: string }>(`select id from run where task_id=? and state in ('queued','working')`, turn.id)) endRun(store, id, 'stopped')
  store.run('update question set closed_at=? where task_id=? and closed_at is null', store.now(), turn.id)
  nextTurn(store, turn.project_id)
}
