import { newId, type Store } from '../db/store.ts'
import { firstModelAgain } from './backup.ts'
import { OwnerError } from './errors.ts'
import { endTurn, isRouting, nextTurn, openForOwner, sayInChat, workers } from './coordinator.ts'
import { decide } from './decision.ts'
import { afterRepeats, isDesigner } from './designer.ts'
import { finishTask } from './handoff.ts'
import { answerOpenCalls, saveMessage } from './history.ts'
import { addAllowance } from './limits.ts'
import { lookAgain } from './looks.ts'
import { endRun, queueRun } from './queue.ts'
import { getRequest, MAX_DECISIONS, requestOf, setRequest, stopRequest, taskEnded, turnStopped } from './requests.ts'
import { resultFiles } from './results.ts'
import { getTask, setTaskState } from './state.ts'

/** Why the engine itself asks. */
export type Reason = 'time' | 'tokens' | 'money' | 'day' | 'no_progress' | 'no_hand_in' | 'provider' | 'config' | 'no_model' | 'internal'
  | 'key' | 'credit' | 'busy' | 'too_long' | 'sensitive' | 'context' | 'routing' | 'camera' | 'decisions' | 'repeats'

export type QuestionKind = 'agent' | 'engine' | 'decision'
export interface Question {
  id: string
  taskId: string
  /** "agent": the agent asked, any text answers it. "engine" and "decision": one of the choice ids answers it. */
  kind: QuestionKind
  reason: string
  text: string
  choices: { id: string; label: string }[]
  createdAt: number
}

interface QuestionRow { id: string; task_id: string; run_id: string; kind: QuestionKind; reason: string; text: string; choices: string; detail: string; created_at: number; closed_at: number | null }

const LIMITS: ReadonlySet<Reason> = new Set<Reason>(['time', 'tokens', 'money', 'day'])

/** Questions about what a model or its service did. "Try again" goes back to the first model of the agent. */
const ABOUT_MODEL: ReadonlySet<string> = new Set<Reason>(['provider', 'no_model', 'key', 'credit', 'busy', 'sensitive', 'context'])

/** Ends the run, when it is still open, and puts the task under "Needs you". Returns the id of the question. */
export function ask(store: Store, runId: string, q: { kind: QuestionKind; reason: string; text: string; choices: Question['choices']; detail?: object }): string {
  const { task_id: taskId } = store.get<{ task_id: string }>('select task_id from run where id=?', runId)!
  const id = newId()
  endRun(store, runId, 'asked')
  setTaskState(store, taskId, 'needs_you', 'engine')
  store.run('insert into question(id,task_id,run_id,kind,reason,text,choices,detail,created_at) values(?,?,?,?,?,?,?,?,?)',
    id, taskId, runId, q.kind, q.reason, q.text, JSON.stringify(q.choices), JSON.stringify(q.detail ?? {}), store.now())
  store.event('question.asked', { taskId, runId }, { question: id, kind: q.kind, reason: q.reason })
  return id
}

export function askForAgent(store: Store, runId: string, text: string, choices: string[]): void {
  ask(store, runId, { kind: 'agent', reason: 'agent', text, choices: choices.map(c => ({ id: c, label: c })) })
}

/** Ends the run and puts the task under "Needs you", with what was saved and up to three choices. */
export function askAboutProblem(store: Store, runId: string, reason: Reason, text: string, detail: object = {}): void {
  const { task_id: taskId } = store.get<{ task_id: string }>('select task_id from run where id=?', runId)!
  answerOpenCalls(store, taskId, reason === 'no_progress' ? 'cut' : 'not_run')
  if (reason === 'routing') {
    // The answer is the id of an agent.
    ask(store, runId, { kind: 'engine', reason, text, choices: [...workers(store).map(a => ({ id: a.id, label: a.name })), { id: 'stop', label: 'Nobody' }] })
    return
  }
  const files = resultFiles(store, taskId)
  const saved = isRouting(store, taskId) ? '' : files.length ? ` Saved so far: ${files.map(f => `${f.path} (version ${f.version})`).join(', ')}.` : ' No file is saved yet.'
  ask(store, runId, {
    kind: 'engine', reason, detail,
    text: `${text}${saved}`,
    choices: [
      { id: 'more', label: LIMITS.has(reason) ? 'More time' : 'Try again' },
      // Of two directions the owner has to pick one, so there is nothing to accept as it is.
      ...(files.length && !isDesigner(store, taskId) ? [{ id: 'accept', label: 'Accept as it is' }] : []),
      { id: 'stop', label: 'Stop' },
    ],
  })
}

/** The camera could not help. The run ended when the Designer asked for the pictures. */
export function askAboutCamera(store: Store, runId: string, text: string): void {
  ask(store, runId, {
    kind: 'engine', reason: 'camera', text: `${text} Both pages are saved.`,
    choices: [{ id: 'more', label: 'Try again' }, { id: 'without', label: 'Go on without pictures' }, { id: 'stop', label: 'Stop' }],
  })
}

/** A turn that would be one decision too many. It asks before any model is called. */
export function askAboutDecisions(store: Store, runId: string): void {
  const { task_id: taskId } = store.get<{ task_id: string }>('select task_id from run where id=?', runId)!
  ask(store, runId, {
    kind: 'engine', reason: 'decisions', text: `The coordinator has made ${getRequest(store, requestOf(store, taskId)!)!.max_decisions} decisions in this request, and it is not finished yet. "Go on" allows ${MAX_DECISIONS} more.`,
    choices: [{ id: 'more', label: 'Go on' }, { id: 'finish', label: 'Finish here' }, { id: 'stop', label: 'Stop' }],
  })
}

/** What the owner says at the limit. His own words that this turn has not read yet go to the next one, unless he stops everything. */
function atLimit(store: Store, taskId: string, answer: string): void {
  const requestId = requestOf(store, taskId)!
  if (answer === 'stop') stopRequest(store, requestId)
  else if (answer === 'more') {
    store.run('update work_request set max_decisions=max_decisions+?, updated_at=? where id=?', MAX_DECISIONS, store.now(), requestId)
    queueRun(store, taskId, 'owner')
  } else {
    store.run('update post set task_id=null, request_id=null, unrouted=1 where task_id=? and delivered_seq is null', taskId)
    setRequest(store, requestId, 'finished')
    sayInChat(store, getTask(store, taskId).project_id, 'This request is finished here, as you chose.', taskId)
    endTurn(store, taskId, 'owner')
  }
}

export const ANSWERED = 'The owner answered your question: '

/** Saves the answer and does what it says; only inside write(). Returns false when the question was already closed. */
export function closeQuestion(store: Store, questionId: string, answer: string, feedback = ''): boolean {
  const q = store.get<QuestionRow>('select * from question where id=?', questionId)
  if (!q) throw new OwnerError('not_found', 'There is no such question.')
  if (q.closed_at !== null) return false
  const text = answer.trim()
  if (!text) throw new OwnerError('bad_input', 'The answer is empty.')
  const choices = JSON.parse(q.choices) as Question['choices']
  const isNeither = q.kind === 'decision' && text === 'neither'
  if (q.kind !== 'agent' && !isNeither && !choices.some(c => c.id === text)) throw new OwnerError('bad_input', 'This is not one of the choices.')

  store.run('update question set answer=?, closed_at=? where id=?', text, store.now(), q.id)
  store.event('question.answered', { taskId: q.task_id, runId: q.run_id }, { question: q.id })
  if (q.kind === 'agent') resume(store, q.task_id, ANSWERED + text)
  else if (q.kind === 'decision') decide(store, q.id, text as 'A' | 'B' | 'neither', feedback.trim())
  else if (q.reason === 'decisions') atLimit(store, q.task_id, text)
  else if (q.reason === 'routing' && text !== 'stop') openForOwner(store, q.task_id, text)
  else if (text === 'accept') finishTask(store, q.task_id, 'owner')
  else if (text === 'stop') stopTask(store, q.task_id)
  else if (q.reason === 'camera' && text === 'more') lookAgain(store, q.task_id, q.run_id)
  else if (text === 'without') {
    store.run('update task set without_pictures=1 where id=?', q.task_id)
    resume(store, q.task_id, 'The page camera could not take pictures, and the owner wants you to go on without them. Check both pages by reading their code: widths, contrast, long words, the phone. Then call show_directions.')
  }
  else {
    if (LIMITS.has(q.reason as Reason)) addAllowance(store, q.task_id, JSON.parse(q.detail) as object)
    resume(store, q.task_id, q.reason === 'repeats' ? afterRepeats(store, q.task_id) : 'The owner looked at the task and wants you to go on. Continue from where you were.')
    if (ABOUT_MODEL.has(q.reason)) firstModelAgain(store, q.task_id)
  }
  return true
}

export function resume(store: Store, taskId: string, content: string): void {
  const runId = queueRun(store, taskId, 'owner')
  saveMessage(store, taskId, runId, 'answer', { role: 'user', content })
}

/** Stops a task in any open state. Returns false when it was already finished or stopped. */
export function stopTask(store: Store, taskId: string): boolean {
  const { state, project_id: projectId, step_id: stepId } = getTask(store, taskId)
  if (state === 'done' || state === 'stopped') return false
  setTaskState(store, taskId, 'stopped', 'owner')
  for (const { id } of store.all<{ id: string }>(`select id from run where task_id=? and state in ('queued','working')`, taskId)) endRun(store, id, 'stopped')
  store.run('update question set closed_at=? where task_id=? and closed_at is null', store.now(), taskId)
  store.run(`update look set state='stopped', closed_at=? where task_id=? and state='open'`, store.now(), taskId)
  // Nothing will ever arrive for these. In a request they end too, so that the coordinator hears of it. Else each one says so.
  for (const { id } of store.all<{ id: string }>(
    `select t.id from task_input i join task t on t.id=i.task_id where i.from_task_id=? and i.file_version_id is null and t.state='waiting'`, taskId)) {
    store.event('task.blocked', { taskId: id }, { by: taskId })
    if (getTask(store, id).step_id) stopTask(store, id)
  }
  if (isRouting(store, taskId)) {
    turnStopped(store, taskId)
    nextTurn(store, projectId)
  } else if (stepId) taskEnded(store, taskId)
  return true
}

export function openQuestions(store: Store): Question[] {
  return store.all<QuestionRow>('select * from question where closed_at is null order by created_at, rowid').map(q => ({
    id: q.id, taskId: q.task_id, kind: q.kind, reason: q.reason, text: q.text, choices: JSON.parse(q.choices) as Question['choices'], createdAt: q.created_at,
  }))
}
