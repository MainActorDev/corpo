// The test of a model: one tiny real call with one tool. A list of models proves nothing, because an account without
// credit can read that too. Requests that a service turns down cost nothing, so the ways it may differ are tried one by one.
import type { ProviderResponse } from '@mainactordev/steward'
import type { ModelTestResult } from '../api-types.ts'
import { connect, type ModelRow, type ProviderRow } from './connect.ts'
import { plainPng } from '../png.ts'
import { ModelRefusal } from './refusal.ts'

/** For all tries together. A model on the owner's own machine may have to be loaded first. */
export const TEST_MS = 60_000
/** Room for a model that thinks before it answers. */
const MAX_ANSWER = 2000

const TOOL = { type: 'function' as const, function: { name: 'ping', description: 'Says that the connection works. Call it once.', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
const MESSAGES = [{ role: 'system' as const, content: 'This is a test of the connection. Answer only by calling the tool.' }, { role: 'user' as const, content: 'Call the tool "ping" now.' }]

/** Large enough for services that refuse very small pictures. */
const PICTURE = { type: 'image' as const, data: plainPng(64, 64, [0, 150, 0]).toString('base64'), mimeType: 'image/png' }
const LOOK = [{ role: 'system' as const, content: 'This is a test of the connection. Answer with one word.' }, { role: 'user' as const, content: 'Which colour has this picture? Answer with one English word.', parts: [PICTURE] }]

type Ways = Pick<ModelRow, 'answer_limit' | 'usage_asked' | 'thinking_field'>
export interface Tested { result: ModelTestResult; status: number | null; found?: Ways & { reports_usage: number }; /** Whether it reads pictures, when that is certain. */ images?: boolean | null }

const waysOf = (p: ProviderRow): Ways[] => p.format === 'anthropic'
  ? [{ answer_limit: 'max_tokens', usage_asked: 1, thinking_field: 1 }, { answer_limit: 'max_tokens', usage_asked: 1, thinking_field: 0 }]
  : [['max_tokens', 1], ['max_completion_tokens', 1], ['max_tokens', 0], ['max_completion_tokens', 0]].map(([limit, asked]) =>
    ({ answer_limit: limit as Ways['answer_limit'], usage_asked: asked as number, thinking_field: 1 }))

const OF_KIND: Partial<Record<ModelRefusal['kind'], ModelTestResult>> = { key: 'key', credit: 'credit', busy: 'busy', moved: 'address' }

function resultOf(e: unknown): Tested {
  const status = (e as { status?: unknown }).status
  const code = typeof status === 'number' ? status : null
  if (e instanceof ModelRefusal) return { status: code, result: OF_KIND[e.kind] ?? (e.about.model ? 'model' : e.kind === 'missing' ? 'address' : 'other') }
  // A good status without a usable answer: something else lives at this address.
  if (code !== null) return { status: code, result: code >= 500 || code === 408 ? 'failing' : 'other' }
  const { code: kind, message } = e as { code?: unknown; message?: unknown }
  return { status: null, result: message === 'the answer was cut' ? 'other' : String(message).includes('in the middle') ? 'failing' : kind === 'PROVIDER_TIMEOUT' || kind === 'PROVIDER_UNAVAILABLE' ? 'unreachable' : 'other' }
}

/** One small picture and a question about its colour. Null when nothing is certain, such as after a broken connection. */
async function readsPictures(p: ProviderRow, m: ModelRow, key: string | null, until: number): Promise<boolean | null> {
  const left = until - Date.now()
  if (left <= 0) return null
  const { provider, maxOutputTokens } = connect(p, m, key, m.effort, { timeoutMs: left })
  try {
    const { message, finishReason } = await provider.complete(LOOK, [], { remainingMs: left, params: { max_tokens: Math.min(MAX_ANSWER, maxOutputTokens) } })
    if (/\bgreen\b/i.test(message.content ?? '')) return true
    // An answer without the colour comes from a model that never got the picture.
    return finishReason === 'stop' && message.content?.trim() ? false : null
  } catch (e) {
    return e instanceof ModelRefusal && e.kind === 'request' && !e.about.model && [400, 415, 422].includes(e.status ?? 0) ? false : null
  }
}

export async function probe(p: ProviderRow, m: ModelRow, key: string | null, timeoutMs = TEST_MS): Promise<Tested> {
  const until = Date.now() + timeoutMs
  let refusal: unknown
  let alwaysThinks = false
  /** Only a refusal of the request itself can be about the way it was asked. */
  const isAboutTheRequest = (e: unknown) => e instanceof ModelRefusal && e.kind === 'request' && !e.about.model

  for (const tools of [[TOOL], []]) {
    for (const ways of waysOf(p)) {
      let thought = false
      const left = Math.max(1, until - Date.now())
      const { provider, maxOutputTokens } = connect(p, { ...m, ...ways }, key, m.effort, { timeoutMs: left, onThought: () => { thought = true } })
      let answer: ProviderResponse
      try {
        answer = await provider.complete(MESSAGES, tools, { remainingMs: left, params: { max_tokens: Math.min(MAX_ANSWER, maxOutputTokens) } })
      } catch (e) {
        if (!isAboutTheRequest(e)) return resultOf(e)
        // The first refusal says the most: it is about the usual way, with a tool.
        refusal ??= e
        if ((e as ModelRefusal).about.thinking) alwaysThinks = true
        continue
      }
      if (alwaysThinks || thought) return { result: 'always_thinks', status: null }
      const found = { ...ways, reports_usage: answer.usage ? 1 : 0 }
      if (answer.message.tool_calls?.some(c => c.function.name === TOOL.function.name)) {
        if (answer.finishReason === 'length') return { result: 'too_long', status: null, found }
        return { result: 'works', status: null, found, images: await readsPictures(p, { ...m, ...ways }, key, until) }
      }
      if (answer.finishReason === 'length') return { result: 'too_long', status: null }
      return answer.message.content?.trim() || tools.length === 0 ? { result: 'no_tools', status: null } : { result: 'other', status: null }
    }
    // Asking again without the tool would only repeat what is already certain.
    if (alwaysThinks) return { result: 'always_thinks', status: null }
  }
  return resultOf(refusal)
}
