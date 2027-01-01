// Opens one page or one feed of the public web, and nothing else: https on port 443, no private address, the same check at every redirect,
// and the connection goes to exactly the address that was checked.
import { request } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import { pipeline } from 'node:stream'
import { createGunzip } from 'node:zlib'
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

function open({ url, host, address }: { url: URL; host: string; address: string }, signal: AbortSignal, connect: FetchOptions['connect'], accept: string): Promise<IncomingMessage> {
  const to = connect?.(address)
  return new Promise((resolve, reject) => {
    const req = request({
      host: to?.host ?? address, port: to?.port ?? 443, ...(to ? { ca: to.ca } : {}),
      // The certificate must belong to the name, although the connection goes to a number.
      ...(isIP(host) ? {} : { servername: host }),
      path: `${url.pathname}${url.search}`, method: 'GET', agent: false, signal,
      headers: { host: url.host, 'user-agent': 'Corpo/1.0 (reads single pages for its owner)', accept, 'accept-encoding': 'identity' },
    }, resolve)
    req.on('error', reject)
    req.end()
  })
}

function typeOf(res: IncomingMessage): { type: string; charset: string | undefined } {
  const [type = '', ...rest] = (res.headers['content-type'] ?? '').toLowerCase().split(';').map(p => p.trim())
  return { type, charset: rest.find(p => p.startsWith('charset='))?.slice(8).replace(/["']/g, '') || undefined }
}
function kindOf(type: string): Page['kind'] {
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html'
  if (/^text\/[\w.+-]+$/.test(type) || /^application\/([\w.-]+\+)?json$/.test(type)) return 'text'
  throw new PageError('this is not a text page, so it cannot be read')
}

/** Some sites send gzip although nobody asked for it. It is unpacked piece by piece, so the limit counts what comes out of it. */
function unpacked(res: IncomingMessage): AsyncIterable<Buffer> {
  const how = (res.headers['content-encoding'] ?? 'identity').trim().toLowerCase()
  if (how === 'identity' || how === '') return res
  if (how !== 'gzip' && how !== 'x-gzip') throw new PageError('the site sends this page packed in a way that cannot be read')
  // An error of either side ends the other, and the reader below gets it.
  return pipeline(res, createGunzip(), () => {})
}

async function bodyOf(res: IncomingMessage): Promise<{ bytes: Buffer; cut: boolean }> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of unpacked(res)) {
    chunks.push(chunk)
    if ((size += chunk.length) > MAX_PAGE_BYTES) return { bytes: Buffer.concat(chunks).subarray(0, MAX_PAGE_BYTES), cut: true }
  }
  return { bytes: Buffer.concat(chunks), cut: false }
}

const decode = (bytes: Buffer, charset = 'utf-8'): string => {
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

/** The way to everything outside. `take` reads the answer that is no redirect, within the same time limit. */
async function get<T>(input: string, { signal: outer, resolver = systemResolver, timeoutMs = PAGE_MS, connect }: FetchOptions, accept: string, take: (res: IncomingMessage, url: string) => Promise<T>): Promise<T> {
  const timer = AbortSignal.timeout(timeoutMs)
  const signal = outer ? AbortSignal.any([timer, outer]) : timer
  let next = input
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const place = await within(check(next, resolver), signal)
      const res = await open(place, signal, connect, accept)
      try {
        const status = res.statusCode ?? 0
        const { location } = res.headers
        if (status >= 300 && status < 400 && location) {
          try { next = new URL(location, place.url).href } catch { throw new PageError('the site sent the reader on to a broken address') }
          continue
        }
        if (status !== 200) throw new PageError(`the site answered with the code ${status}`)
        return await take(res, place.url.href)
      } finally { res.destroy() }
    }
  } catch (e) {
    if (e instanceof PageError) throw e
    if (outer?.aborted) throw new PageError('the work was stopped')
    // The text of the error can hold what the site sent, so only its kind is told.
    if (timer.aborted) throw new PageError(`the site did not send the page within ${Math.ceil(timeoutMs / 1000)} seconds`)
    const code = String((e as { code?: unknown }).code ?? '')
    if (/^Z_/.test(code)) throw new PageError('the site sent a packed page that is broken')
    throw new PageError(/CERT|TLS|SSL|SIGNED/.test(code) ? 'the site has no valid certificate for this name' : 'the site cannot be reached')
  }
  throw new PageError(`the site sent the reader on more than ${MAX_REDIRECTS} times`)
}

export const fetchPage = (input: string, options: FetchOptions = {}): Promise<Page> => get(input, options, 'text/html, application/json, text/*;q=0.9', async (res, url) => {
  const { type, charset } = typeOf(res)
  const kind = kindOf(type)
  const { bytes, cut } = await bodyOf(res)
  return { url, kind, body: decode(bytes, charset), cut }
})

export interface Feed { url: string; body: string }
const FEED_TYPES = ['application/rss+xml', 'application/atom+xml', 'application/xml', 'text/xml']
/** XML can name its own encoding. It counts when the site does not name one. */
const declaredIn = (bytes: Buffer): string | undefined => /^\s*<\?xml[^>]*?encoding\s*=\s*["']([\w.-]+)["']/.exec(bytes.subarray(0, 200).toString('latin1'))?.[1]

export const fetchFeed = (input: string, options: FetchOptions = {}): Promise<Feed> => get(input, options, FEED_TYPES.join(', '), async (res, url) => {
  const { type, charset } = typeOf(res)
  if (!FEED_TYPES.includes(type)) throw new PageError('this is not a feed')
  const { bytes, cut } = await bodyOf(res)
  // Half a feed is not valid XML.
  if (cut) throw new PageError('the feed is longer than 2 MB, so it cannot be read')
  return { url, body: decode(bytes, charset ?? declaredIn(bytes)) }
})
