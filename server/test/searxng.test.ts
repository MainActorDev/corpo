// SearXNG over real HTTP: what is asked, what is taken, and what each failure is called.
import { createServer, type AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { readConfig, readSearxng } from '../src/config.ts'
import { SearxngError, searxngAddress, searxngSearch, type SearxngFailure } from '../src/plugins/web/searxng.ts'
import { closeFakes, fakeSearxng, page, type SearxReply } from './support/fakes.ts'

afterEach(closeFakes)
const HOSTILE = 'planted words of the service'
const failed = async (work: Promise<unknown>): Promise<SearxngFailure> => {
  const e: unknown = await work.then(() => { throw new Error('It did not fail.') }, (x: unknown) => x)
  expect(e).toBeInstanceOf(SearxngError)
  const { billed, kind, message } = e as SearxngError
  expect(billed).toBe(false)
  // Neither what the service wrote nor where it is.
  expect(message).not.toMatch(/planted|127\.0\.0\.1|http/)
  return kind
}
async function search(find: () => SearxReply, options: { timeoutMs?: number; engines?: string[]; signal?: AbortSignal; path?: string } = {}) {
  const searxng = await fakeSearxng(find)
  const { signal, path = '', ...rest } = options
  return { searxng, answer: searxngSearch({ address: () => searxng.url + path, ...rest })('free tools & more', 8, signal) }
}
const kindOf = async (find: () => SearxReply, options?: Parameters<typeof search>[1]) => {
  const { answer } = await search(find, options)
  return failed(answer)
}
const urls = async (find: () => SearxReply, options?: Parameters<typeof search>[1]) => {
  const { answer } = await search(find, options)
  return (await answer).results.map(r => r.url)
}

describe('a search through SearXNG', () => {
  it('asks exactly this, and gives the results by score for no credits', async () => {
    const { searxng, answer } = await search(() => [
      { title: 'Low', url: 'https://low.example/', content: 'l', score: 0.5 }, { title: 'High', url: 'https://high.example/', content: 'h', score: 9 }, { title: null, url: 'https://none.example/', content: null, score: null },
    ])
    expect(await answer).toEqual({ credits: 0, results: [
      { title: 'High', url: 'https://high.example/', text: 'h' }, { title: 'Low', url: 'https://low.example/', text: 'l' }, { title: '', url: 'https://none.example/', text: '' },
    ] })
    expect(searxng.requests).toHaveLength(1)
    expect(searxng.requests[0]).toMatchObject({ method: 'GET', path: '/search' })
    expect(searxng.requests[0]!.query).toEqual({ q: 'free tools & more', format: 'json', engines: 'google cse' })
    for (const header of ['authorization', 'cookie']) expect(searxng.requests[0]!.headers).not.toHaveProperty(header)
  })

  it('keeps the path of the address, and names several engines', async () => {
    const { searxng, answer } = await search(() => [{ url: 'https://a.example/', engine: 'mojeek' }], { path: '/find', engines: ['google cse', 'mojeek'] })
    expect((await answer).results).toHaveLength(1)
    expect(searxng.requests[0]).toMatchObject({ path: '/find/search', query: { engines: 'google cse,mojeek' } })
  })

  it('drops what other engines found, what is not https, and what is more than asked for', async () => {
    expect(await urls(() => [
      { url: 'https://shop.example/', engine: 'bing', score: 99 }, { url: 'http://plain.example/', score: 50 }, { url: 'nonsense', score: 40 },
      // Found by both. SearXNG names only one of them as "engine".
      { url: 'https://both.example/', engine: 'bing', engines: ['bing', 'google cse'], score: 30 },
      ...Array.from({ length: 12 }, (_, i) => ({ url: `https://r.example/${i}`, score: 20 - i })),
    ])).toEqual(['https://both.example/', ...Array.from({ length: 7 }, (_, i) => `https://r.example/${i}`)])
  })

  it('tells a blocked engine from a search that found nothing', async () => {
    expect(await urls(() => [])).toEqual([])
    expect(await urls(() => [{ url: 'http://plain.example/' }])).toEqual([])
    expect(await kindOf(() => ({ blocked: [['google cse', 'Suspended: planted']] }))).toBe('blocked')
    // The name is not known there, so others answered in its place.
    expect(await kindOf(() => [{ url: 'https://a.example/', engine: 'bing' }])).toBe('blocked')
    // One of two is blocked. The other one is enough.
    expect(await urls(() => ({ blocked: [['mojeek', 'x']], results: [{ url: 'https://a.example/' }] }), { engines: ['google cse', 'mojeek'] })).toEqual(['https://a.example/'])
  })

  it.each([[403, 'json_off'], [429, 'busy'], [500, 'failing'], [503, 'failing'], [404, 'not_searxng'], [401, 'not_searxng'], [204, 'not_searxng']] as const)('calls the status %i %s', async (status, kind) => {
    expect(await kindOf(() => (_req, res) => { res.writeHead(status, { 'content-type': 'application/json' }).end(status === 204 ? undefined : JSON.stringify({ error: HOSTILE })) })).toBe(kind)
  })

  it.each([
    ['text that is not JSON', page(HOSTILE, 'application/json')], ['a web page', page(`<!doctype html><title>${HOSTILE}</title>`)], ['JSON of something else', page('{"results":[]}', 'application/json')],
    ['a result without an address', page('{"query":"x","results":[{"title":"planted"}]}', 'application/json')], ['an empty answer', page('', 'application/json')],
  ])('does not take %s for SearXNG', async (_name, listener) => { expect(await kindOf(() => listener)).toBe('not_searxng') })

  it('does not follow a redirect', async () => {
    const other = await fakeSearxng(() => [{ url: 'https://a.example/' }])
    expect(await kindOf(() => (_req, res) => { res.writeHead(302, { location: `${other.url}/search?q=x&format=json` }).end() })).toBe('not_searxng')
    expect(other.requests).toEqual([])
    // The other place does answer when it is asked.
    expect((await searxngSearch({ address: () => other.url })('x', 8, undefined)).results).toHaveLength(1)
  })

  it('stops reading an answer that is too large', async () => {
    let sent = 0
    expect(await kindOf(() => (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      const more = () => { while (!res.destroyed && res.write('x'.repeat(65_536))) sent += 65_536 }
      res.on('drain', more)
      more()
    })).toBe('not_searxng')
    expect(sent).toBeLessThan(64 * 1024 * 1024)
  })

  it('ends with the time limit, before the first byte and in the middle of the answer', async () => {
    expect(await kindOf(() => () => {}, { timeoutMs: 200 })).toBe('unreachable')
    expect(await kindOf(() => (_req, res) => { res.writeHead(200).write('{"query":') }, { timeoutMs: 200 })).toBe('unreachable')
  })

  it('ends at once when the work is stopped', async () => {
    const stop = new AbortController()
    let closed!: () => void
    const gone = new Promise<void>(done => { closed = done })
    expect(await kindOf(() => (_req, res) => { res.on('close', closed); stop.abort() }, { signal: stop.signal })).toBe('unreachable')
    await gone
  })

  it('says when nobody is there', async () => {
    const server = createServer()
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const { port } = server.address() as AddressInfo
    await new Promise(done => server.close(done))
    expect(await failed(searxngSearch({ address: () => `http://127.0.0.1:${port}` })('x', 8, undefined))).toBe('unreachable')
  })
})

describe('the address of SearXNG', () => {
  it.each([
    ['http://127.0.0.1:18888', 'http://127.0.0.1:18888'], ['http://127.9.9.9/', 'http://127.9.9.9'], ['http://localhost:8080', 'http://localhost:8080'], ['http://[::1]:8080', 'http://[::1]:8080'],
    ['http://10.1.2.3', 'http://10.1.2.3'], ['http://172.16.0.1', 'http://172.16.0.1'], ['http://172.31.255.254', 'http://172.31.255.254'], ['http://192.168.1.5:80/', 'http://192.168.1.5'], ['http://[fd12::1]', 'http://[fd12::1]'],
    ['http://searxng:8080', 'http://searxng:8080'], ['  http://searxng:8080/find/  ', 'http://searxng:8080/find'], ['https://search.example', 'https://search.example'], ['https://search.example:8443/a/b//', 'https://search.example:8443/a/b'],
    ['HTTPS://Search.Example/A', 'https://search.example/A'], ['http://2130706433', 'http://127.0.0.1'], ['http://[::ffff:10.0.0.1]', 'http://[::ffff:a00:1]'], ['http://searxng/@me', 'http://searxng/@me'],
  ])('can be %j', (input, address) => { expect(searxngAddress(input)).toEqual({ address }) })

  it.each([
    ['', 'not a web address'], ['nonsense', 'not a web address'], ['127.0.0.1:18888', 'not a web address'], ['ftp://127.0.0.1', 'start with http'], ['file:///etc/passwd', 'start with http'], ['javascript:alert(1)', 'start with http'],
    ['http://user:pass@127.0.0.1', 'name or a password'], ['http://user@127.0.0.1', 'name or a password'], ['https://:pass@search.example', 'name or a password'], ['https://@search.example', 'name or a password'],
    ['http://127.0.0.1/?q=1', 'before any'], ['http://127.0.0.1/?', 'before any'], ['http://127.0.0.1/#a', 'before any'], ['http://127.0.0.1#', 'before any'],
    ['http://search.example', 'Use https'], ['http://8.8.8.8', 'Use https'], ['http://172.32.0.1', 'Use https'], ['http://172.15.0.1', 'Use https'], ['http://192.169.0.1', 'Use https'], ['http://11.0.0.1', 'Use https'], ['http://169.254.169.254', 'Use https'], ['http://0.0.0.0', 'Use https'],
    ['http://[2001:4860::1]', 'Use https'], ['http://[fe80::1]', 'Use https'], ['http://[::ffff:8.8.8.8]', 'Use https'], ['http://localhost.example', 'Use https'], ['http://127.0.0.1.example', 'Use https'], ['http://134744072', 'Use https'],
    [`https://search.example/${'x'.repeat(500)}`, 'longer than'],
  ])('cannot be %j', (input, why) => { expect(searxngAddress(input)).toEqual({ refused: expect.stringContaining(why) }) })

  it('and the engines come from the environment at first', () => {
    const usual = { address: 'http://127.0.0.1:18888', engines: ['google cse'] }
    expect(readSearxng({})).toEqual(usual)
    expect(readSearxng({ CORPO_SEARXNG_URL: '', CORPO_SEARXNG_ENGINES: ' , ' })).toEqual(usual)
    expect(readConfig({ CORPO_SEARXNG_URL: 'http://searxng:8080/', CORPO_SEARXNG_ENGINES: ' google cse, mojeek ,,' }).searxng).toEqual({ address: 'http://searxng:8080', engines: ['google cse', 'mojeek'] })
    expect(() => readSearxng({ CORPO_SEARXNG_URL: 'http://search.example' })).toThrow('CORPO_SEARXNG_URL cannot be used. Plain http')
  })
})
