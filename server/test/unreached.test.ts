// A service that was never reached did not bill anything. One that was reached and then fell silent may have.
import { createServer, type AddressInfo, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { zaiProvider } from '../src/models/zai.ts'
import { neverConnected } from '../src/models/refusal.ts'
import { priceOf } from '../src/models/catalog.ts'
import type { SearchError } from '../src/plugins/web/search.ts'
import { tavilySearch } from '../src/plugins/web/tavily.ts'
import { openCompany, type Company } from './support/company.ts'
import { call, closeFakes, fakeZai, plays } from './support/fakes.ts'
import { stateOf, until } from './support/setup.ts'

const companies = new Set<Company>()
const servers = new Set<Server>()
afterEach(async () => {
  for (const c of companies) await c.close()
  companies.clear()
  for (const s of servers) s.close()
  servers.clear()
  await closeFakes()
})

/** Takes every connection and does this once the first bytes are there. */
async function socketServer(then: (end: () => void) => void): Promise<string> {
  const server = createServer(socket => { socket.on('error', () => {}).once('data', () => then(() => socket.resetAndDestroy())) })
  servers.add(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v4`
}
/** A port that was free a moment ago, so nobody listens there. */
async function closedPort(): Promise<string> {
  const server = createServer()
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  await new Promise(done => server.close(done))
  return `http://127.0.0.1:${port}/v4`
}
const PLACES = {
  'a refused connection': closedPort,
  'a name that nobody has': async () => 'http://no-such-name.invalid/v4',
  'a connection that is reset': () => socketServer(reset => reset()),
  'a service that does not answer in time': () => socketServer(() => {}),
}
const FREE: ReadonlySet<string> = new Set(['a refused connection', 'a name that nobody has'])
/** Short only where the time is what ends the call. A name lookup can be slow on a busy machine. */
const patience = (name: string) => name === 'a service that does not answer in time' ? 300 : 30_000
const each = Object.entries(PLACES).map(([name, place]) => [name, FREE.has(name), place] as const)

describe('a model service that cannot be reached', () => {
  it.each(each)('after %s the reservation goes back: %s', async (name, free, place) => {
    const zai = await fakeZai(plays({ manager: [call('hand_in')] }))
    let baseUrl = await place()
    const c = await openCompany({ zai, engine: { priceOf, providerFor: model => zaiProvider({ model, baseUrl, key: 'k', effort: 'high', timeoutMs: patience(name) }) } })
    companies.add(c)
    const t = c.give(c.manager, 'Write', 'Write it.')
    c.engine.start()
    await until('it asks', () => stateOf(c.engine, t.taskId) === 'needs_you')
    const spend = c.store.all<{ state: string; micros: number; reserved_micros: number; refused: number | null }>('select state, micros, reserved_micros, refused from spend')
    expect(spend).toHaveLength(3)
    for (const s of spend) expect(s).toEqual({ state: free ? 'settled' : 'kept', micros: free ? 0 : s.reserved_micros, reserved_micros: expect.any(Number), refused: free ? 0 : null })
    const b = await c.owner()
    const { today } = (await b.get('/api/limits')).json()
    expect(today.spentMicros === 0).toBe(free)
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ reason: 'provider', text: expect.stringContaining(free ? 'cannot be reached' : 'failed 3 times') })
    const { steps } = (await b.get(`/api/threads/${t.threadId}`)).json()
    expect(steps[0].detail.error).toContain(free ? 'could not be reached. It cost nothing' : 'No answer came')
    // The service is there again.
    baseUrl = zai.baseUrl
    c.engine.answerQuestion(q!.id, 'more')
    await until('the call goes through', () => zai.requests.length > 0)
  })

  it('counts no search for it either, but one for a connection that broke', async () => {
    const credits = async (address: string, ms: number) => tavilySearch(() => 'k', address)('x', 1, AbortSignal.timeout(ms)).then(() => undefined, (e: SearchError) => e.billed)
    for (const [name, free, place] of each) expect(await credits(await place(), patience(name)), name).toBe(!free)
  })
})

describe('certain that there was no connection', () => {
  const failed = (cause: object) => Object.assign(new TypeError('fetch failed'), { cause })
  it.each([
    ['no name', failed({ code: 'ENOTFOUND', syscall: 'getaddrinfo' }), true],
    ['no route', failed({ code: 'EHOSTUNREACH', syscall: 'connect' }), true],
    ['no network', failed({ code: 'ENETUNREACH', syscall: 'connect' }), true],
    ['every address refused', failed({ code: 'ECONNREFUSED', errors: [{ code: 'ECONNREFUSED', syscall: 'connect' }, { code: 'EHOSTUNREACH', syscall: 'connect' }] }), true],
    ['one address refused, one timed out', failed({ code: 'ECONNREFUSED', errors: [{ code: 'ECONNREFUSED', syscall: 'connect' }, { code: 'ETIMEDOUT', syscall: 'connect' }] }), false],
    ['the route lost while reading', failed({ code: 'EHOSTUNREACH', syscall: 'read' }), false],
    ['a reset', failed({ code: 'ECONNRESET', syscall: 'read' }), false],
    ['a timeout while connecting', failed({ code: 'UND_ERR_CONNECT_TIMEOUT' }), false],
    ['nothing known', new Error('x'), false],
    ['no error at all', undefined, false],
  ])('%s: %#', (_name, e, sure) => { expect(neverConnected(e)).toBe(sure) })
})
