// The search service. Its text about errors is never passed on, only our own words.
import * as z from 'zod'
import { isUnbilled, neverConnected } from '../../models/refusal.ts'

export const TAVILY = 'https://api.tavily.com/search'
const SEARCH_MS = 30_000
const MAX_BYTES = 4 * 1024 * 1024

export interface Found { title: string; url: string; text: string }
export interface SearchAnswer { results: Found[]; /** Null when the service did not say. */ credits: number | null }
/** Finds pages. Throws a SearchError. */
export type Search = (query: string, max: number, signal: AbortSignal | undefined) => Promise<SearchAnswer>

export class SearchError extends Error {
  /** False when it is certain that nothing was counted. */
  readonly billed: boolean
  constructor(message: string, billed: boolean) {
    super(message)
    this.name = 'SearchError'
    this.billed = billed
  }
}

const Answer = z.object({
  results: z.array(z.object({ title: z.string().nullish(), url: z.string(), content: z.string().nullish() })),
  usage: z.object({ credits: z.int().min(0) }).nullish().catch(null),
})

const HELP = 'Tell the owner, or go on without a search and say what you could not check.'
const wordsFor = (status: number): string =>
  status === 401 || status === 403 ? `the key for web search was not accepted; the owner can save a new one under Settings, Secrets. ${HELP}`
  : [402, 432, 433, 434].includes(status) ? `the account for web search has no credits left. ${HELP}`
  : status === 429 ? 'web search gets too many requests; wait and use fewer searches'
  : status < 500 ? 'web search did not accept this query; use other words'
  : 'web search does not work right now; try again later'

async function read(res: Response): Promise<unknown> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body ?? []) {
    chunks.push(chunk)
    if ((size += chunk.length) > MAX_BYTES) throw new Error('too large')
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** `key` is asked at every search, so a new key works at once. */
export const tavilySearch = (key: () => string | undefined, address = TAVILY): Search => async (query, max, signal) => {
  const k = key()
  if (!k) throw new SearchError(`web search has no key; the owner can add it under Settings, Secrets. ${HELP}`, false)
  let res: Response
  try {
    res = await fetch(address, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(SEARCH_MS), ...(signal ? [signal] : [])]),
      headers: { authorization: `Bearer ${k}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, search_depth: 'basic', max_results: max, include_usage: true }),
    })
    if (res.ok) {
      const { results, usage } = Answer.parse(await read(res))
      return { results: results.map(r => ({ title: r.title ?? '', url: r.url, text: r.content ?? '' })), credits: usage?.credits ?? null }
    }
    await res.body?.cancel()
  } catch (e) {
    if (neverConnected(e)) throw new SearchError('web search cannot be reached; try again later', false)
    throw new SearchError('web search did not answer as expected; try again later', true)
  }
  throw new SearchError(wordsFor(res.status), !isUnbilled(res.status))
}
