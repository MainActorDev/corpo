// Opens one page of the public web, and nothing else: https on port 443, no private address, the same check at every redirect,
// and the connection goes to exactly the address that was checked.
import { request } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import { addressAllowed, checkWebhookUrl, GuardError, resolveChecked, systemResolver, type Resolver } from '@mainactordev/steward/net/address-guard'

const MAX_REDIRECTS = 5
const PAGE_MS = 15_000
export const MAX_PAGE_BYTES = 2 * 1024 * 1024

/** The page was not read. The words are ours and go to the agent. */
export class PageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PageError'
  }
}

export interface Page { url: string; kind: 'html' | 'text'; body: string; /** The page is longer than what was read. */ cut: boolean }

export interface FetchOptions {
  signal?: AbortSignal | undefined
  /** For tests: other names, a shorter time, and a local server behind a checked address with a certificate of its own. */
  resolver?: Resolver
  timeoutMs?: number
  connect?: (address: string) => { host: string; port: number; ca: string }
}

/** Every address passes here: the first one and each redirect. */
async function check(input: string, resolver: Resolver): Promise<{ url: URL; host: string; address: string }> {
  const c = checkWebhookUrl(input)
  if (!c.ok) throw new PageError(c.reason === 'not_https' ? 'only addresses that start with https:// can be opened' : 'this address cannot be opened')
  if (c.url.port !== '') throw new PageError('only the normal web port can be opened')
  try {
    const { address } = await resolveChecked(c.host, resolver, addressAllowed)
    return { url: c.url, host: c.host, address }
  } catch (e) {
    throw new PageError(e instanceof GuardError && e.reason === 'blocked_address' ? 'this address is not on the public web' : 'there is no site with this name')
  }
}

function open({ url, host, address }: { url: URL; host: string; address: string }, signal: AbortSignal, connect: FetchOptions['connect']): Promise<IncomingMessage> {
  const to = connect?.(address)
  return new Promise((resolve, reject) => {
    const req = request({
      host: to?.host ?? address, port: to?.port ?? 443, ...(to ? { ca: to.ca } : {}),
      // The certificate must belong to the name, although the connection goes to a number.
      ...(isIP(host) ? {} : { servername: host }),
      path: `${url.pathname}${url.search}`, method: 'GET', agent: false, signal,
      headers: { host: url.host, 'user-agent': 'Corpo/1.0 (reads single pages for its owner)', accept: 'text/html, application/json, text/*;q=0.9', 'accept-encoding': 'identity' },
    }, resolve)
    req.on('error', reject)
    req.end()
  })
}

function kindOf(res: IncomingMessage): { kind: Page['kind']; charset: string } {
  const [type = '', ...rest] = (res.headers['content-type'] ?? '').toLowerCase().split(';').map(p => p.trim())
  const charset = rest.find(p => p.startsWith('charset='))?.slice(8).replace(/["']/g, '') || 'utf-8'
  if (type === 'text/html' || type === 'application/xhtml+xml') return { kind: 'html', charset }
  if (/^text\/[\w.+-]+$/.test(type) || /^application\/([\w.-]+\+)?json$/.test(type)) return { kind: 'text', charset }
  throw new PageError('this is not a text page, so it cannot be read')
}

async function bodyOf(res: IncomingMessage): Promise<{ bytes: Buffer; cut: boolean }> {
  if ((res.headers['content-encoding'] ?? 'identity') !== 'identity') throw new PageError('the site sends this page packed, which was not asked for')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res as AsyncIterable<Buffer>) {
    chunks.push(chunk)
    if ((size += chunk.length) > MAX_PAGE_BYTES) return { bytes: Buffer.concat(chunks).subarray(0, MAX_PAGE_BYTES), cut: true }
  }
  return { bytes: Buffer.concat(chunks), cut: false }
}

const decode = (bytes: Buffer, charset: string): string => {
  try { return new TextDecoder(charset).decode(bytes) } catch { return new TextDecoder().decode(bytes) }
}

/** Ends with the signal, also while something waits that does not know the signal, such as a name lookup. */
function within<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason as Error)
    if (signal.aborted) return stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

export async function fetchPage(input: string, { signal: outer, resolver = systemResolver, timeoutMs = PAGE_MS, connect }: FetchOptions = {}): Promise<Page> {
  const timer = AbortSignal.timeout(timeoutMs)
  const signal = outer ? AbortSignal.any([timer, outer]) : timer
  let next = input
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const place = await within(check(next, resolver), signal)
      const res = await open(place, signal, connect)
      try {
        const status = res.statusCode ?? 0
        const { location } = res.headers
        if (status >= 300 && status < 400 && location) {
          try { next = new URL(location, place.url).href } catch { throw new PageError('the site sent the reader on to a broken address') }
          continue
        }
        if (status !== 200) throw new PageError(`the site answered with the code ${status}`)
        const { kind, charset } = kindOf(res)
        const { bytes, cut } = await bodyOf(res)
        return { url: place.url.href, kind, body: decode(bytes, charset), cut }
      } finally { res.destroy() }
    }
  } catch (e) {
    if (e instanceof PageError) throw e
    if (outer?.aborted) throw new PageError('the work was stopped')
    // The text of the error can hold what the site sent, so only its kind is told.
    if (timer.aborted) throw new PageError(`the site did not send the page within ${Math.ceil(timeoutMs / 1000)} seconds`)
    const code = String((e as { code?: unknown }).code ?? '')
    throw new PageError(/CERT|TLS|SSL|SIGNED/.test(code) ? 'the site has no valid certificate for this name' : 'the site cannot be reached')
  }
  throw new PageError(`the site sent the reader on more than ${MAX_REDIRECTS} times`)
}
