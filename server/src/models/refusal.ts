import { ProviderError } from '@mainactordev/steward'

/** What the model service said no to. The text of the service is not in here: it may repeat the key. */
export type RefusalKind = 'key' | 'credit' | 'busy' | 'sensitive' | 'context' | 'missing' | 'moved' | 'request'

/** What the text of the service was about, for the test of a model. The text itself is not kept. */
export interface About { model: boolean; thinking: boolean }

export class ModelRefusal extends ProviderError {
  readonly kind: RefusalKind
  readonly retryAfterMs: number
  readonly about: About
  /** Private, so that no log and no answer gets it by accident. */
  readonly #text: string
  constructor(kind: RefusalKind, status: number, retryAfterMs = 0, about: About = { model: false, thinking: false }, text = '') {
    super(`the model service refused (${kind})`, kind === 'busy' ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_BAD_REQUEST', status, kind === 'busy')
    this.name = 'ModelRefusal'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
    this.about = about
    this.#text = text
  }

  /** What the service wrote, made safe to show to the owner. Only for the test of a model. */
  said(key: string | null): string | null { return shownWords(this.#text, key) }
}

const MOST_WORDS = 200
/** Words from outside in one short line, without the key and without anything that looks like one, whole or half hidden. */
export function shownWords(text: string, key: string | null): string | null {
  const clean = (key ? text.replaceAll(key, '[hidden]') : text).replace(/[\p{C}\s]+/gu, ' ')
    .replace(/\S*(?:\w\*{2,}\w|\*{3,})\S*/g, '[hidden]').replace(/[\w.+/=~-]{20,}/g, '[hidden]').trim()
  return clean.length > MOST_WORDS ? `${clean.slice(0, MOST_WORDS)}…` : clean || null
}

/** No connection was made, so the service never got the call and nothing was billed. */
export class NotReached extends ProviderError {
  constructor() {
    super('the model service cannot be reached', 'PROVIDER_UNAVAILABLE', undefined, true)
    this.name = 'NotReached'
  }
}

const NO_NAME = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'EAI_NODATA', 'EAI_NONAME'])
const NO_ROUTE = new Set(['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ENETDOWN', 'EHOSTDOWN', 'EADDRNOTAVAIL'])

/**
 * True only when it is certain that a fetch never got a connection. Some of these codes can also come from a connection
 * that stood and then broke, so the step that failed must be the name lookup or the connecting. A timeout is never certain.
 */
export function neverConnected(e: unknown): boolean {
  const { code, syscall, errors, cause } = Object(e) as { code?: string; syscall?: string; errors?: unknown; cause?: unknown }
  // A name with several addresses: each of them must have failed like that.
  if (Array.isArray(errors) && errors.length > 0) return errors.every(neverConnected)
  if (code !== undefined && syscall !== undefined) return (syscall === 'getaddrinfo' && NO_NAME.has(code)) || (syscall === 'connect' && NO_ROUTE.has(code))
  return cause !== undefined && neverConnected(cause)
}

const KINDS: Record<number, RefusalKind> = { 401: 'key', 403: 'key', 402: 'credit', 404: 'missing', 413: 'context', 429: 'busy', 529: 'busy' }
export const kindOfStatus = (status: number): RefusalKind => KINDS[status] ?? (status >= 300 && status < 400 ? 'moved' : 'request')

/**
 * True when the service turned the call down before it did any work, so nothing was billed. 408 is a timeout, and nobody
 * knows what happened before it.
 */
export const isUnbilled = (status: unknown): boolean => typeof status === 'number' && status >= 400 && status < 500 && status !== 408
