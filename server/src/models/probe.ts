// The test of a model: one tiny real call with one tool. A list of models proves nothing, because an account without
// credit can read that too. Requests that a service turns down cost nothing, so the ways it may differ are tried one by one.
import type { ProviderResponse } from '@mainactordev/steward'
import type { ModelTestResult, PictureTest } from '../api-types.ts'
import { connect, type ModelRow, type ProviderRow } from './connect.ts'
import { stripedPng } from '../png.ts'
import { ModelRefusal, shownWords } from './refusal.ts'

/** For all tries together. A model on the owner's own machine may have to be loaded first. */
export const TEST_MS = 60_000
/** Room for a model that thinks before it answers. */
const MAX_ANSWER = 2000

const TOOL = { type: 'function' as const, function: { name: 'ping', description: 'Says that the connection works. Call it once.', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
const MESSAGES = [{ role: 'system' as const, content: 'This is a test of the connection. Answer only by calling the tool.' }, { role: 'user' as const, content: 'Call the tool "ping" now.' }]

/** Three stripes in an order that nobody guesses. Large enough for services that refuse very small pictures. */
const PICTURE = { type: 'image' as const, data: stripedPng(384, 256, [[255, 220, 0], [0, 60, 220], [220, 0, 0]]).toString('base64'), mimeType: 'image/png' }
const SEEN = /\byellow\b.*\bblue\b.*\bred\b/is
/** Words of a model that got no picture. */
const NOTHING_SEEN = /(?:\b(?:no|not|cannot|unable|without)\b|n['\u2019]t\b).{0,60}\b(?:see|view|pictures?|images?|attach\w*|visual\w*)\b/is
const SYSTEM = { role: 'system' as const, content: 'This is a test of the connection. Answer in a few words.' }
const QUESTION = { role: 'user' as const, content: 'The picture has three stripes. Name their colours from left to right, in English. If you cannot see a picture, say so.' }

type Ways = Pick<ModelRow, 'answer_limit' | 'usage_asked' | 'thinking_field'>
export interface Tested { result: ModelTestResult; status: number | null; found?: Ways & { reports_usage: number }; /** Only when it works. */ pictures?: PictureTested }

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

/** `reads` is null when nothing is certain. `why` says what came back. */
export interface PictureTested { reads: boolean | null; why: PictureTest }

/**
 * One small picture and a question about its colours. Only two things prove that a model cannot read it: it says so, or the
 * service refuses the picture and takes the same question without it. Everything else is "not known", and the first real
 * picture finds it out.
 */
async function readsPictures(p: ProviderRow, m: ModelRow, key: string | null, until: number): Promise<PictureTested> {
  const ask = (parts?: (typeof PICTURE)[]) => {
    const left = Math.max(1, until - Date.now())
    const { provider, maxOutputTokens } = connect(p, m, key, m.effort, { timeoutMs: left })
    return provider.complete([SYSTEM, parts ? { ...QUESTION, parts } : QUESTION], [], { remainingMs: left, params: { max_tokens: Math.min(MAX_ANSWER, maxOutputTokens) } })
  }
  try {
    const { message, finishReason } = await ask([PICTURE])
    const text = message.content ?? ''
    const why = { status: null, said: shownWords(text, key) }
    if (SEEN.test(text)) return { reads: true, why: { kind: 'answered', ...why } }
    if (finishReason !== 'stop' || !why.said) return { reads: null, why: { kind: 'no_answer', ...why } }
    return { reads: NOTHING_SEEN.test(text) ? false : null, why: { kind: 'answered', ...why } }
  } catch (e) {
    if (!(e instanceof ModelRefusal)) {
      const { status } = e as { status?: unknown }
      return { reads: null, why: { kind: 'no_answer', status: typeof status === 'number' ? status : null, said: null } }
    }
    const why = { status: e.status ?? null, said: e.said(key) }
    if (e.kind !== 'request' || e.about.model || ![400, 415, 422].includes(e.status ?? 0)) return { reads: null, why: { kind: 'no_answer', ...why } }
    const alsoWithout = await ask().then(() => false, () => true)
    return { reads: alsoWithout ? null : false, why: { kind: 'refused', ...why } }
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
        return { result: 'works', status: null, found, pictures: await readsPictures(p, { ...m, ...ways }, key, until) }
      }
      if (answer.finishReason === 'length') return { result: 'too_long', status: null }
      return answer.message.content?.trim() || tools.length === 0 ? { result: 'no_tools', status: null } : { result: 'other', status: null }
    }
    // Asking again without the tool would only repeat what is already certain.
    if (alwaysThinks) return { result: 'always_thinks', status: null }
  }
  return resultOf(refusal)
}
