// What went wrong with a model call, in our own words. The text of the service is never used.
import { kindOfStatus, ModelRefusal, NotReached, type RefusalKind } from '../models/refusal.ts'
import type { Reason } from './questions.ts'

export type Problem = { reason: Reason; text: string; detail?: object }

export const SETTINGS = 'Settings, Secrets'

const TEXT: Record<Exclude<RefusalKind, 'request'>, string> = {
  key: `The model service did not accept the key. Save a new one under ${SETTINGS}, then choose "Try again".`,
  credit: `The account at the model service has no credit left, or its allowance is used up. Add credit there, or save the key of another account under ${SETTINGS}, then choose "Try again".`,
  busy: 'The model service gets too many requests right now and refused several times in a row. Wait a few minutes, then choose "Try again".',
  sensitive: 'The model service refused because it sees the content as sensitive. Change the task with a message in its thread, or stop it.',
  context: 'The history of this task is longer than the model can read. Accept what is there, or stop and start a smaller task.',
}

export const problemOfKind = (kind: Exclude<RefusalKind, 'request'>): Problem => ({ reason: kind, text: TEXT[kind] })

/** After the last try of a call. `tries` says how many there were. */
export function problemOfFailure(e: unknown, tries: number): Problem {
  const { retryable, status } = e as { retryable?: unknown; status?: unknown }
  const code = typeof status === 'number' ? status : undefined
  const kind = e instanceof ModelRefusal ? e.kind : code !== undefined && code >= 400 && code < 500 && code !== 408 ? kindOfStatus(code) : undefined
  if (kind && kind !== 'request') return problemOfKind(kind)
  if (e instanceof NotReached) return { reason: 'provider', text: `The model service cannot be reached. Corpo tried ${tries} times. Check that this server is connected to the internet, then choose "Try again".` }
  if (retryable === true) return { reason: 'provider', text: `The model service failed ${tries} times in a row.` }
  return { reason: 'provider', text: `The model service refused the request${code === undefined ? '' : ` (code ${code})`}.` }
}

/** Why an answer ended, when that means it cannot be used. */
export function problemOfFinish(finish: string | null): Problem | undefined {
  return finish === 'sensitive' ? problemOfKind('sensitive') : finish === 'model_context_window_exceeded' ? problemOfKind('context') : undefined
}

const FINISHES = new Set(['stop', 'tool_calls', 'length', 'sensitive', 'model_context_window_exceeded'])
/** Only known words are saved. */
export const finishWord = (finish: string | null): string | null => finish === null ? null : FINISHES.has(finish) ? finish : 'other'
