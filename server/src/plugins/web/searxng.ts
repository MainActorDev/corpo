// SearXNG, a search service that the owner runs himself. It needs no key and costs nothing. Its own text about errors is
// never passed on, only our own words, and those never hold the address.
import { BlockList, isIP } from 'node:net'
import * as z from 'zod'
import type { SearchTestResult } from '../../api-types.ts'
import { cleanAddress } from './addresses.ts'
import { HELP, readText, SearchError, TooLarge, type Search } from './search.ts'

export const SEARXNG = 'http://127.0.0.1:18888'
export const ENGINES: readonly string[] = ['google cse']
const SEARCH_MS = 20_000
const MAX_ADDRESS = 500

// The address

const near = new BlockList()
for (const [net, bits] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) near.addSubnet(net, bits, 'ipv4')
near.addAddress('::1', 'ipv6')
near.addSubnet('fc00::', 7, 'ipv6')

/** This machine, a private address, or a name without a dot, such as that of a container. */
function isNear(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '')
  const kind = isIP(host)
  return kind ? near.check(host, kind === 6 ? 'ipv6' : 'ipv4') : !host.includes('.')
}

/** The address in one spelling, or in plain words why it cannot be used. */
export function searxngAddress(input: string): { address: string } | { refused: string } {
  const text = input.trim()
  let url: URL
  try { url = new URL(text) } catch { return { refused: 'This is not a web address. Type one such as http://127.0.0.1:18888.' } }
  if (text.length > MAX_ADDRESS) return { refused: `The address is longer than ${MAX_ADDRESS} characters.` }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { refused: 'The address must start with http:// or https://.' }
  if (url.username || url.password || url.host === '' || /^[^/]*[/\\]+[^/\\?#]*@/.test(text)) return { refused: 'The address must not hold a name or a password.' }
  if (/[?#]/.test(text)) return { refused: 'The address must end before any ? or #.' }
  if (url.protocol === 'http:' && !isNear(url.hostname)) return { refused: 'Plain http is only for this machine, a private address or a name without a dot. Use https:// for any other.' }
  return { address: url.href.replace(/\/+$/, '') }
}

// The search

export type SearxngFailure = Exclude<SearchTestResult, 'works'>
const WORDS: Record<SearxngFailure, string> = {
  unreachable: 'the search service cannot be reached',
  json_off: 'the search service does not give its results as JSON; the owner must switch that on in its settings',
  busy: 'web search gets too many requests; wait and use fewer searches',
  failing: 'the search service does not work right now; try again later',
  blocked: 'the search engine behind the search service gives no results, because it is blocked or switched off',
  not_searxng: 'the search service did not answer as expected; the owner must check its address',
}

export class SearxngError extends SearchError {
  readonly kind: SearxngFailure
  constructor(kind: SearxngFailure) {
    super(kind === 'busy' ? WORDS[kind] : `${WORDS[kind]}. ${HELP}`, false)
    this.name = 'SearxngError'
    this.kind = kind
  }
}

const Answer = z.object({
  query: z.string(),
  results: z.array(z.object({
    title: z.string().nullish(), url: z.string(), content: z.string().nullish(), score: z.number().nullish(),
    engine: z.string().nullish(), engines: z.array(z.string()).nullish(),
  })),
  unresponsive_engines: z.array(z.unknown()).nullish(),
})

const failureOf = (status: number): SearxngFailure | undefined =>
  status === 200 ? undefined : status === 403 ? 'json_off' : status === 429 ? 'busy' : status >= 500 ? 'failing' : 'not_searxng'

export interface SearxngOptions { /** Asked at every search, so a new one counts at once. */ address: () => string; engines?: readonly string[]; timeoutMs?: number }

export const searxngSearch = ({ address, engines = ENGINES, timeoutMs = SEARCH_MS }: SearxngOptions): Search => async (query, max, signal) => {
  const url = `${address()}/search?${new URLSearchParams({ q: query, format: 'json', engines: engines.join(',') }).toString()}`
  let text: string
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { accept: 'application/json' }, signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) })
    const failure = failureOf(res.status)
    if (failure) {
      await res.body?.cancel()
      throw new SearxngError(failure)
    }
    text = await readText(res).catch((e: unknown) => { throw e instanceof TooLarge ? new SearxngError('not_searxng') : e })
  } catch (e) { throw e instanceof SearxngError ? e : new SearxngError('unreachable') }

  let answer: z.output<typeof Answer>
  try { answer = Answer.parse(JSON.parse(text)) } catch { throw new SearxngError('not_searxng') }
  // For a name that it does not know, SearXNG asks its own choice of engines without a word.
  const asked = answer.results.filter(r => [r.engine, ...(r.engines ?? [])].some(e => e != null && engines.includes(e)))
  // A blocked engine looks like a search without results. Only this list tells.
  if (asked.length === 0 && (answer.results.length > 0 || answer.unresponsive_engines?.length)) throw new SearxngError('blocked')
  return {
    results: asked.filter(r => cleanAddress(r.url)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, max)
      .map(r => ({ title: r.title ?? '', url: r.url, text: r.content ?? '' })),
    credits: 0,
  }
}
