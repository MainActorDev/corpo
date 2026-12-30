// What both formats share: the way to a service, its refusals, and the fields that the owner adds to a request.
import { ProviderError } from '@mainactordev/steward'
import type { Effort, KeyHeader } from '../api-types.ts'
import { kindOfStatus, ModelRefusal, neverConnected, NotReached, type RefusalKind } from './refusal.ts'

export const CALL_MS = 10 * 60_000
const MAX_RETRY_AFTER_MS = 30_000
const MAX_ERROR_BYTES = 64 * 1024

export interface CallOptions {
  model: string
  address: string
  /** Null for a service that needs none. */
  key: string | null
  keyHeader: KeyHeader
  effort: Effort | null
  extra: Record<string, unknown>
  timeoutMs?: number | undefined
}

export const keyHeaders = ({ key, keyHeader }: Pick<CallOptions, 'key' | 'keyHeader'>): Record<string, string> =>
  key === null ? {} : keyHeader === 'bearer' ? { authorization: `Bearer ${key}` } : { 'x-api-key': key }

/**
 * Corpo sets these itself, or they would change what a call may cost or which model answers. Neither format lets them
 * through, whatever is saved.
 */
export const PROTECTED: ReadonlySet<string> = new Set([
  'model', 'models', 'route', 'fallback', 'fallbacks', 'messages', 'prompt', 'system', 'tools', 'tool_choice', 'functions', 'function_call', 'stream', 'stream_options',
  'max_tokens', 'max_completion_tokens', 'max_output_tokens', 'n', 'best_of', 'cache_control',
])
export const allowedFields = (extra: Record<string, unknown>, more: readonly string[] = []): Record<string, unknown> =>
  Object.fromEntries(Object.entries(extra).filter(([name]) => !PROTECTED.has(name) && !more.includes(name)))

interface ErrorBody { code?: unknown; type?: unknown; message?: unknown; details?: { error_code?: unknown } | null }

async function errorIn(res: Response): Promise<ErrorBody> {
  try {
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const chunk of res.body ?? []) {
      chunks.push(chunk)
      if ((size += chunk.length) > MAX_ERROR_BYTES) break
    }
    const { error } = Object(JSON.parse(Buffer.concat(chunks).toString('utf8'))) as { error?: unknown }
    return typeof error === 'string' ? { message: error } : Object(error) as ErrorBody
  } catch { return {} } // The status is enough.
}

/**
 * Sends one request and gives back a good answer, or throws what went wrong. `kindOf` knows the codes of one service.
 * A redirect is never followed, because it would carry the key to another address.
 */
export async function ask(url: string, init: RequestInit, kindOf: (error: ErrorBody, status: number) => RefusalKind | undefined = () => undefined): Promise<Response> {
  const res = await fetch(url, { ...init, redirect: 'manual' }).catch(e => { throw neverConnected(e) ? new NotReached() : e })
  if (res.ok) return res
  const { status } = res
  const error = await errorIn(res)
  if ((status < 500 && status !== 408) || status === 529) {
    const said = [error.code, error.type, error.message].map(String).join(' ').toLowerCase()
    const after = Number(res.headers.get('retry-after')) * 1000
    throw new ModelRefusal(kindOf(error, status) ?? kindOfStatus(status), status, after > 0 ? Math.min(after, MAX_RETRY_AFTER_MS) : 0, {
      model: /model/.test(said) && /not[ _]found|n[o']t exist|unknown|no such|invalid[ _]model|not a valid model/.test(said),
      thinking: /thinking\.type\.|turn thinking off/.test(said),
    }, [error.code, error.message].filter(x => typeof x === 'string' || typeof x === 'number').join(': '))
  }
  throw new ProviderError('the model service failed', 'PROVIDER_UNAVAILABLE', status, true)
}

/** Without a reason at its end the stream was cut, and half an answer must not be used. */
export const cutAnswer = () => new ProviderError('the answer was cut', 'PROVIDER_UNAVAILABLE', undefined, true)
