// The owner picks between two directions. Each time he is asked is a round of its own, and every answer stays on record.
import type { Store } from '../db/store.ts'
import type { Direction, Letter } from './designer.ts'
import { OwnerError } from './errors.ts'
import { finishTask, tellChat } from './handoff.ts'
import { addAllowance } from './limits.ts'
import { ask, resume } from './questions.ts'
import type { Claim } from './queue.ts'
import { getRequest, reopenStep, requestOf, wentOn } from './requests.ts'
import { getTask, setTaskState } from './state.ts'

export interface DecisionRow { question_id: string; task_id: string; round: number; version_a: string; version_b: string; looked: number }

export const NEITHER = 'The owner picked neither direction. Save a new version of both, look at them, then call show_directions again. What the owner said: '

/** The newest round of a task. */
export const lastDecision = (store: Store, taskId: string): DecisionRow | undefined =>
  store.get<DecisionRow>('select * from decision where task_id=? order by round desc limit 1', taskId)

/** Ends the run and asks the owner to pick; only inside write(). `looked`: the Designer saw pictures of exactly these versions. */
export function askToPick(store: Store, claim: Claim, question: string, a: Direction, b: Direction, looked: boolean): void {
  const round = (lastDecision(store, claim.taskId)?.round ?? 0) + 1
  const id = ask(store, claim.runId, { kind: 'decision', reason: 'decision', text: question, choices: [a, b].map(d => ({ id: d.letter, label: `${d.letter}, ${d.name}` })) })
  store.run('insert into decision(question_id,task_id,round,version_a,version_b,looked) values(?,?,?,?,?,?)', id, claim.taskId, round, a.versionId, b.versionId, looked ? 1 : 0)
  store.event('decision.asked', { taskId: claim.taskId, runId: claim.runId }, { question: id, round })
}

/** Does what the answer says, in the transaction that closed the question. */
export function decide(store: Store, questionId: string, answer: Letter | 'neither', feedback: string): void {
  const d = store.get<DecisionRow>('select * from decision where question_id=?', questionId)!
  if (answer === 'neither' && !feedback) throw new OwnerError('bad_input', 'Say what should be different, so that the Designer can draw two new directions.')
  store.run('insert into decision_answer(question_id,answer,feedback,at) values(?,?,?,?)', questionId, answer, answer === 'neither' ? feedback : null, store.now())
  store.event('decision.answered', { taskId: d.task_id }, { question: questionId, answer })
  if (answer === 'neither') {
    addAllowance(store, d.task_id, {})
    resume(store, d.task_id, NEITHER + feedback)
    return
  }
  // From here on this is the only file that the task hands on.
  store.run('update task set picked_version_id=? where id=?', answer === 'A' ? d.version_a : d.version_b, d.task_id)
  finishTask(store, d.task_id, 'owner')
}

/** The titles of the tasks that got the picked file. */
const receivers = (store: Store, taskId: string): string[] =>
  store.all<{ title: string }>('select distinct t.title from task_input i join task t on t.id=i.task_id where i.from_task_id=? and i.file_version_id is not null order by t.rowid', taskId).map(t => t.title)

const isStopped = (store: Store, taskId: string): boolean => {
  const id = requestOf(store, taskId)
  return id !== null && getRequest(store, id)!.state === 'stopped'
}

export const canUndo = (store: Store, d: Pick<DecisionRow, 'question_id' | 'task_id'>): boolean =>
  getTask(store, d.task_id).state === 'done' && lastDecision(store, d.task_id)?.question_id === d.question_id && receivers(store, d.task_id).length === 0
  && !wentOn(store, d.task_id) && !isStopped(store, d.task_id)

/** Opens the question again; only inside write(). */
export function undoPick(store: Store, questionId: string): void {
  const d = store.get<DecisionRow>('select * from decision where question_id=?', questionId)
  if (!d) throw new OwnerError('not_found', 'There is no such decision.')
  const task = getTask(store, d.task_id)
  if (task.state !== 'done' || lastDecision(store, d.task_id)?.question_id !== questionId) throw new OwnerError('bad_input', 'There is no pick to undo here.')
  const got = receivers(store, d.task_id)
  if (got.length) throw new OwnerError('in_use', `The picked page was already handed on to ${got.map(t => JSON.stringify(t)).join(', ')}, so the pick cannot be undone. Write in the project chat what should change.`)
  if (wentOn(store, d.task_id)) throw new OwnerError('in_use', 'The coordinator has already started the next step after your pick, so the pick cannot be undone. Write in the project chat what should change.')
  if (isStopped(store, d.task_id)) throw new OwnerError('bad_input', 'The request of this pick was stopped, so the pick cannot be undone. Write in the project chat what should happen.')
  store.run('update decision_answer set undone_at=? where question_id=? and undone_at is null', store.now(), questionId)
  store.run('update task set picked_version_id=null where id=?', d.task_id)
  store.run('update question set answer=null, closed_at=null where id=?', questionId)
  setTaskState(store, d.task_id, 'needs_you', 'owner')
  reopenStep(store, d.task_id)
  store.event('decision.undone', { taskId: d.task_id }, { question: questionId })
  tellChat(store, d.task_id, `You took back your pick for "${task.title}". The question is open again.`)
}
