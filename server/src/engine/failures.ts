// What went wrong with a model call, in our own words. The text of the service is never used.
import type { SwitchReason } from '../api-types.ts'
import { kindOfStatus, ModelRefusal, NotReached, type RefusalKind } from '../models/refusal.ts'
import { PLACE } from '../models/store.ts'
import type { Reason } from './questions.ts'

/** `switchFor` is set when another model could go on. Without it the owner is always asked. */
export type Problem = { reason: Reason; text: string; detail?: object; switchFor?: SwitchReason }

type Known = Exclude<RefusalKind, 'request' | 'missing' | 'moved'>
const isKnown = (kind: RefusalKind): kind is Known => kind !== 'request' && kind !== 'missing' && kind !== 'moved'
/** `who` is the provider that was called, by the name that the owner gave it. */
const TEXT: Record<Known, (who: string) => string> = {
  key: who => `${who} did not accept the key. Save a new one under ${PLACE}, then choose "Try again".`,
  credit: who => `The account at ${who} has no credit left, or its allowance is used up. Add credit there, or save the key of another account under ${PLACE}, then choose "Try again".`,
  busy: who => `${who} gets too many requests right now and refused several times in a row. Wait a few minutes, then choose "Try again".`,
  sensitive: who => `${who} refused because it sees the content as sensitive. Change the task with a message in its thread, or stop it.`,
  context: () => 'The history of this task is longer than the model can read. Accept what is there, or stop and start a smaller task.',
}

const problemOfKind = (kind: Known, who: string): Problem => ({ reason: kind, text: TEXT[kind](who), ...(kind === 'sensitive' || kind === 'context' ? {} : { switchFor: kind }) })
export const notFit = (): string => TEXT.context('')

/** After the last try of a call. `tries` says how many there were. */
export function problemOfFailure(e: unknown, tries: number, who: string): Problem {
  const { retryable, status } = e as { retryable?: unknown; status?: unknown }
  const code = typeof status === 'number' ? status : undefined
  const kind = e instanceof ModelRefusal ? e.kind : code !== undefined && code >= 400 && code < 500 && code !== 408 ? kindOfStatus(code) : undefined
  if (kind && isKnown(kind)) return problemOfKind(kind, who)
  if (kind === 'missing') return { reason: 'provider', switchFor: 'missing', text: `${who} does not know the address or the model (code ${code}). Check both under ${PLACE}, then choose "Try again".` }
  if (kind === 'moved') return { reason: 'provider', text: `${who} sent the call on to another address (code ${code}). Corpo does not follow, because the key would go along. Check the address under ${PLACE}, then choose "Try again".` }
  if (e instanceof NotReached) return { reason: 'provider', switchFor: 'unreachable', text: `${who} cannot be reached. Corpo tried ${tries} times. Check that this server is connected and that the service runs, then choose "Try again".` }
  if (retryable === true) return { reason: 'provider', switchFor: 'failing', text: `${who} failed ${tries} times in a row.` }
  return { reason: 'provider', text: `${who} refused the request${code === undefined ? '' : ` (code ${code})`}.` }
}

const REASONS: Partial<Record<SwitchReason, Reason>> = { credit: 'credit', key: 'key', no_key: 'no_model', busy: 'busy' }
/** One question about both models. Its reason is that of the first one, because "Try again" goes back to it. */
export const bothFailed = (first: { name: string; reason: SwitchReason; text: string }, backup: { name: string; text: string }): Problem => ({
  reason: REASONS[first.reason] ?? 'provider', text: `Neither ${first.name} nor its backup ${backup.name} could go on. ${first.name}: ${first.text} ${backup.name}: ${backup.text}`,
})

/** Why an answer ended, when that means it cannot be used. */
export function problemOfFinish(finish: string | null, who: string): Problem | undefined {
  if (finish === 'sensitive') return problemOfKind('sensitive', who)
  if (finish === 'model_context_window_exceeded') return problemOfKind('context', who)
  return finishWord(finish) === 'other' ? { reason: 'provider', text: `${who} ended the answer for a reason that Corpo does not know, so nothing in it was used.` } : undefined
}

const FINISHES = new Set(['stop', 'tool_calls', 'length', 'sensitive', 'model_context_window_exceeded'])
/** Only known words are saved. */
export const finishWord = (finish: string | null): string | null => finish === null ? null : FINISHES.has(finish) ? finish : 'other'
