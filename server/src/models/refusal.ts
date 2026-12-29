import { ProviderError } from '@mainactordev/steward'

/** What the model service said no to. Only these words and the status leave this module, never the text of the service. */
export type RefusalKind = 'key' | 'credit' | 'busy' | 'sensitive' | 'context' | 'request'

export class ModelRefusal extends ProviderError {
  readonly kind: RefusalKind
  readonly retryAfterMs: number
  constructor(kind: RefusalKind, status: number, retryAfterMs = 0) {
    super(`the model service refused (${kind})`, kind === 'busy' ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_BAD_REQUEST', status, kind === 'busy')
    this.name = 'ModelRefusal'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
  }
}

export function kindOfStatus(status: number): RefusalKind {
  return status === 401 || status === 403 ? 'key' : status === 402 ? 'credit' : status === 429 ? 'busy' : 'request'
}

/**
 * True when the service turned the call down before it did any work, so nothing was billed. 408 is a timeout, and nobody
 * knows what happened before it.
 */
export const isUnbilled = (status: unknown): boolean => typeof status === 'number' && status >= 400 && status < 500 && status !== 408
