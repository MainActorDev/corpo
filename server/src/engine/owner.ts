import { createHash } from 'node:crypto'
import { newId, type Store } from '../db/store.ts'
import { hasCoordinator, nextTurn } from './coordinator.ts'
import { OwnerError } from './errors.ts'
import { undoPick } from './decision.ts'
import { closeQuestion, stopTask } from './questions.ts'
import { getRequest, stopRequest } from './requests.ts'
import { getTask, type TaskState } from './state.ts'

/** "waiting": the agent reads it after its current step. "none": it is only saved, nobody acts on it. */
export type PostDelivery = 'waiting' | 'none'

const KEEP_REQUESTS_MS = 30 * 24 * 60 * 60_000

/** Saves the owner's message; only inside write(). */
export function savePost(store: Store, threadId: string, text: string): { postId: string; delivery: PostDelivery } {
  if (!text.trim()) throw new OwnerError('bad_input', 'The message is empty.')
  const thread = store.get<{ project_id: string }>('select project_id from thread where id=?', threadId)
  if (!thread) throw new OwnerError('not_found', 'There is no such thread.')
  const task = store.get<{ id: string; state: TaskState }>('select id, state from task where thread_id=?', threadId)
  if (store.get('select 1 from project where chat_thread_id=?', threadId) && hasCoordinator(store)) {
    const postId = newId()
    store.run(`insert into post(id,thread_id,author,text,created_at,unrouted) values(?,?,'owner',?,?,1)`, postId, threadId, text, store.now())
    store.event('post.created', { projectId: thread.project_id }, { post: postId, thread: threadId })
    nextTurn(store, thread.project_id)
    return { postId, delivery: 'waiting' }
  }
  const reaches = task !== undefined && task.state !== 'done' && task.state !== 'stopped'
  const postId = newId()
  store.run(`insert into post(id,thread_id,author,text,created_at,task_id) values(?,?,'owner',?,?,?)`, postId, threadId, text, store.now(), reaches ? task.id : null)
  store.event('post.created', { projectId: thread.project_id, ...(task ? { taskId: task.id } : {}) }, { post: postId, thread: threadId })
  return { postId, delivery: reaches ? 'waiting' : 'none' }
}

/**
 * Does the work and saves its answer under the request id, in one transaction. The same request again changes nothing
 * and gets the first answer. The id with other content is a mistake of the sender and is refused. `by` is the person who
 * sent it, null outside a browser.
 */
export function once<T extends object>(store: Store, requestId: string, by: string | null, content: readonly string[], work: () => T): T & { asOf: string } {
  const what = createHash('sha256').update(JSON.stringify(content)).digest('hex')
  return store.write(() => {
    const seen = store.get<{ what: string; answer: string }>('select what, answer from request where id=?', requestId)
    if (seen) {
      if (seen.what !== what) throw new OwnerError('request_id_used', 'This request id was already used for something else.')
      return JSON.parse(seen.answer) as T & { asOf: string }
    }
    const answer = { ...work(), asOf: String(store.lastEventId()) }
    store.run('delete from request where created_at<?', store.now() - KEEP_REQUESTS_MS)
    store.run('insert into request(id,what,answer,created_at) values(?,?,?,?)', requestId, what, JSON.stringify(answer), store.now())
    return answer
  }, by)
}

/** The first answer to this request, or nothing when it is new. For actions that must wait for something before they are saved. */
export function seenRequest<T extends object>(store: Store, requestId: string, content: readonly string[]): (T & { asOf: string }) | undefined {
  return store.get('select 1 from request where id=?', requestId) ? once<T>(store, requestId, null, content, () => { throw new Error('This request was seen.') }) : undefined
}

/** What the owner can do from a browser. Each call carries the browser's own request id. `by` is the person, null outside a browser. */
export const ownerActions = (store: Store, by: string | null) => ({
  post: (requestId: string, threadId: string, text: string) =>
    once(store, requestId, by, ['post', threadId, text], () => savePost(store, threadId, text)),

  postToProject: (requestId: string, projectId: string, text: string) =>
    once(store, requestId, by, ['project-post', projectId, text], () => {
      const project = store.get<{ chat_thread_id: string }>('select chat_thread_id from project where id=?', projectId)
      if (!project) throw new OwnerError('not_found', 'There is no such project.')
      return savePost(store, project.chat_thread_id, text)
    }),

  answer: (requestId: string, questionId: string, answer: string) =>
    once(store, requestId, by, ['answer', questionId, answer], () => {
      if (!closeQuestion(store, questionId, answer)) throw new OwnerError('already_answered', 'This question is already closed.')
      return { answered: true as const }
    }),

  /** The answer to a decision. `feedback` is only for "neither". */
  decide: (requestId: string, questionId: string, pick: 'A' | 'B' | 'neither', feedback: string) =>
    once(store, requestId, by, ['decide', questionId, pick, feedback], () => {
      if (!store.get('select 1 from decision where question_id=?', questionId)) throw new OwnerError('not_found', 'There is no such decision.')
      if (!closeQuestion(store, questionId, pick, feedback)) throw new OwnerError('already_answered', 'This question is already closed.')
      return { answered: true as const }
    }),

  undoPick: (requestId: string, questionId: string) =>
    once(store, requestId, by, ['undo-pick', questionId], () => {
      undoPick(store, questionId)
      return { undone: true as const }
    }),

  stop: (requestId: string, taskId: string) =>
    once(store, requestId, by, ['stop', taskId], () => {
      if (!store.get('select 1 from task where id=?', taskId)) throw new OwnerError('not_found', 'There is no such task.')
      const stopped = stopTask(store, taskId)
      return { stopped, state: getTask(store, taskId).state }
    }),

  /** The whole request, with all its open tasks. No turn of the coordinator comes for it any more. */
  stopRequest: (requestId: string, id: string) =>
    once(store, requestId, by, ['stop-request', id], () => {
      if (!getRequest(store, id)) throw new OwnerError('not_found', 'There is no such request.')
      const stopped = stopRequest(store, id)
      return { stopped, state: getRequest(store, id)!.state }
    }),
})
