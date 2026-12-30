import type { ImagePart, ProviderMessage } from '@mainactordev/steward'
import type { Store } from '../db/store.ts'
import { keepVersion } from './agents.ts'
import { DECIDE, isLost, isRouting, routingText } from './coordinator.ts'
import { DESIGNER_NUDGE, DESIGNER_TOO_LONG, isDesigner, lettersNote } from './designer.ts'
import { mustOwn, markTime, type Claim } from './queue.ts'
import { PICK_OF_VERSION, type Pick } from './results.ts'
import { keepSkills } from './skills.ts'
import { getTask } from './state.ts'

export type MessageKind = 'opening' | 'continue' | 'nudge' | 'model' | 'tool' | 'repair' | 'owner' | 'answer' | 'look'

/** Text answers in a row, without a tool call, before the owner is asked. */
const MAX_NUDGES = 2
/** Answers in a row that are too long before the owner is asked. */
const MAX_CUT = 2

export const CUT = 'error: the server restarted before this was done, so it changed nothing. Call it again if you still need it.'
export const NOT_RUN = 'error: this did not run, because the run ended first.'
const CONTINUE = 'Continue from where you were.'
const NUDGE = 'You answered with text only, and your task is still open. Save your work with write_file, then call hand_in. If you need something from the owner, call ask_owner.'

export const TOO_LONG = 'Your last answer was too long. It was cut, and nothing in it was done. Work in smaller parts: do one thing in each answer, and split a long text into several shorter files.'
/** Stands in the history for an answer that was cut. */
export const CUT_ANSWER = '(This answer was too long and was cut.)'

/** Saves one message of a task. The numbers have no gaps, so the order is the history. */
export function saveMessage(store: Store, taskId: string, runId: string, kind: MessageKind, message: ProviderMessage, failed = false): number {
  const seq = (store.get<{ n: number | null }>('select max(seq) n from message where task_id=?', taskId)?.n ?? 0) + 1
  store.run('insert into message(task_id,seq,run_id,kind,body,created_at,failed) values(?,?,?,?,?,?,?)', taskId, seq, runId, kind, JSON.stringify(message), store.now(), failed ? 1 : 0)
  store.event('message.saved', { taskId, runId }, { seq, kind, calls: message.tool_calls?.length ?? 0 })
  return seq
}

/** Saves a step of a working run. Only these steps count as progress for the restart rule. */
export function saveStep(store: Store, claim: Claim, kind: 'model' | 'tool', message: ProviderMessage, failed = false): number {
  mustOwn(store, claim)
  const seq = saveMessage(store, claim.taskId, claim.runId, kind, message, failed)
  markTime(store, claim.runId)
  store.run('update run set stalled_starts=0 where id=?', claim.runId)
  return seq
}

export function readHistory(store: Store, taskId: string): ProviderMessage[] {
  return store.all<{ body: string }>('select body from message where task_id=? order by seq', taskId).map(r => JSON.parse(r.body) as ProviderMessage)
}

/** Gives every tool call without a result one: what it really did, or the note that it did not happen. */
export function answerOpenCalls(store: Store, taskId: string, note: 'cut' | 'not_run'): void {
  const model = store.get<{ seq: number; run_id: string; body: string }>(
    `select seq, run_id, body from message where task_id=? and kind='model' order by seq desc limit 1`, taskId)
  if (!model) return
  const answered = new Set(store.all<{ body: string }>('select body from message where task_id=? and seq>?', taskId, model.seq)
    .map(r => (JSON.parse(r.body) as ProviderMessage).tool_call_id))
  for (const call of (JSON.parse(model.body) as ProviderMessage).tool_calls ?? []) {
    if (answered.has(call.id)) continue
    const effect = store.get<{ result: string }>('select result from effect where run_id=? and call_id=?', model.run_id, call.id)
    saveMessage(store, taskId, model.run_id, 'repair',
      { role: 'tool', tool_call_id: call.id, content: effect?.result ?? (note === 'cut' ? CUT : NOT_RUN) }, effect === undefined || effect.result.startsWith('error: '))
  }
}

/** Turns the owner's waiting messages into history. The message and the mark "delivered" are saved together. */
export function deliverPosts(store: Store, claim: Claim): string[] {
  mustOwn(store, claim)
  return store.all<{ id: string; thread_id: string; text: string }>('select id, thread_id, text from post where task_id=? and delivered_seq is null order by created_at, rowid', claim.taskId)
    .map(post => {
      const content = `Message from the owner: ${post.text}`
      const seq = saveMessage(store, claim.taskId, claim.runId, 'owner', { role: 'user', content })
      store.run('update post set delivered_seq=? where id=?', seq, post.id)
      store.event('post.delivered', { taskId: claim.taskId, runId: claim.runId }, { post: post.id, seq, thread: post.thread_id })
      return content
    })
}

/** A tool result or an answer from the owner ends the count of text answers in a row. */
const nudgesInRow = (store: Store, taskId: string): number =>
  store.get<{ n: number }>(`select count(*) n from message where task_id=? and kind='nudge'
    and seq>(select coalesce(max(seq),0) from message where task_id=? and kind in ('tool','repair','owner','answer','look'))`, taskId, taskId)!.n

/** Answers in a row that were cut because they were too long. */
const cutInRow = (store: Store, taskId: string): number =>
  store.get<{ n: number }>(`select count(*) n from spend where task_id=? and finish='length'
    and message_seq>(select coalesce(max(seq),0) from message where task_id=? and kind in ('tool','repair','owner','answer','look'))`, taskId, taskId)!.n

export type NoStart = 'no_hand_in' | 'too_long' | 'routing'

/**
 * Brings the saved history into the shape a model accepts and returns it for Steward's loop.
 *
 * The loop always adds a user message of its own, so the history must end with one. It is saved here, before the
 * loop starts, and then handed to the loop as "its" message instead of a second time in the history. When the last
 * saved message is already from the user (the opening of a run that was cut in its first model call, an owner's
 * message, an answer), that one is used and nothing is added. So a run can be cut and resumed any number of times
 * without a doubled opening or a pile of "continue" messages.
 *
 * Returns a word instead when the agent keeps answering without getting on, so that the owner is asked.
 */
export function prepareHistory(store: Store, claim: Claim): { history: ProviderMessage[]; userMessage: string; images: ImagePart[] } | NoStart {
  mustOwn(store, claim)
  const { taskId, runId } = claim
  answerOpenCalls(store, taskId, 'cut')
  const routing = isRouting(store, taskId)
  keepVersion(store, taskId)
  if (readHistory(store, taskId).length === 0) {
    keepSkills(store, taskId)
    saveMessage(store, taskId, runId, 'opening', { role: 'user', content: routing ? routingText(store, taskId) : openingText(store, taskId) })
  }
  deliverPosts(store, claim)
  const last = readHistory(store, taskId).at(-1)
  if (last?.role === 'assistant') {
    const cut = cutInRow(store, taskId)
    if (cut >= MAX_CUT) return 'too_long'
    if (cut === 0 && routing && isLost(store, taskId)) return 'routing'
    if (nudgesInRow(store, taskId) >= MAX_NUDGES) return 'no_hand_in'
    saveMessage(store, taskId, runId, 'nudge', { role: 'user', content: nudgeFor(store, taskId, cut > 0) })
  } else if (last?.role !== 'user') {
    saveMessage(store, taskId, runId, 'continue', { role: 'user', content: CONTINUE })
  }
  const all = readHistory(store, taskId)
  return { history: all.slice(0, -1), userMessage: all.at(-1)?.content ?? CONTINUE, images: all.at(-1)?.parts ?? [] }
}

function nudgeFor(store: Store, taskId: string, wasCut: boolean): string {
  const designs = isDesigner(store, taskId)
  if (wasCut) return designs ? DESIGNER_TOO_LONG : TOO_LONG
  return isRouting(store, taskId) ? DECIDE : designs ? DESIGNER_NUDGE : NUDGE
}

function openingText(store: Store, taskId: string): string {
  const task = getTask(store, taskId)
  const { goal } = store.get<{ goal: string }>('select goal from project where id=?', task.project_id)!
  const inputs = store.all<{ path: string; version: number; untrusted: number; pick: Pick | null }>(
    `select f.path, v.version, v.untrusted, ${PICK_OF_VERSION} pick from task_input i join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id
     where i.task_id=? order by f.path, v.version`, taskId)
  return [
    `Your task: ${task.title}`,
    task.instructions,
    isDesigner(store, taskId) ? lettersNote(store, taskId, `${task.title}\n${task.instructions}`) : '',
    goal ? `The goal of the whole project, as information. Do only your task:\n${goal}` : '',
    inputs.length ? `Files you were given. Open them with read_file:\n${inputs.map(i => `- ${JSON.stringify(i.path)} version ${i.version}${i.pick === 'picked' ? ' (the page direction that the owner picked)' : ''}${i.untrusted ? ' (written from text of the web)' : ''}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
}
