// Which search service gets the words: the one the owner chose, from the next search on, and never the other one.
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PluginInfo, SpendAnswer, ThreadAnswer } from '../src/api-types.ts'
import { MIGRATIONS } from '../src/db/migrations.ts'
import { openDatabase } from '../src/db/open.ts'
import { MAX_SEARCHES } from '../src/plugins/web/plugin.ts'
import { chosenService } from '../src/plugins/web/service.ts'
import { openCompany, type Company, type CompanyOptions } from './support/company.ts'
import { call, closeFakes, fakeSearxng, fakeTavily, fakeWeb, fakeZai, page, plays, type ModelRequest, type Reply, type SearxReply } from './support/fakes.ts'
import { stateOf, tempDir, until } from './support/setup.ts'
import { openSite, type Browser } from './support/web.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})
const HAND: Reply[] = [call('write_file', { path: 'docs/a.md', content: 'Result.' }), call('hand_in')]
const GOOD = [{ title: 'Tools', url: 'https://tools.example/list', content: 'A list.' }]
const SEARCH = call('web_search', { query: 'free tools' })
const PATH = '/api/plugins/web-search/service'
type Step = Reply | ((r: ModelRequest) => Reply | Promise<Reply>)
const status = (code: number): SearxReply => (_req, res) => { res.writeHead(code).end('planted') }
const hangUp: SearxReply = req => { req.socket.destroy() }

async function research(steps: Step[], { find = () => GOOD, ...options }: { find?: (q: string, n: number) => SearxReply } & Partial<CompanyOptions> = {}) {
  const zai = await fakeZai(plays({ researcher: steps }))
  const searxng = await fakeSearxng(find)
  const tavily = options.tavily ?? await fakeTavily(() => [{ title: 'From Tavily', url: 'https://tavily.example/', content: 't' }])
  const web = await fakeWeb({ 'tools.example': page('<h1>Tools</h1>'), 'evil.example': page('x') })
  const c = await openCompany({ zai, searxng, tavily, web, ...options })
  open.add(c)
  const task = c.give(c.researcher, 'Research', 'Look.')
  return {
    ...c, zai, searxng, tavily, web, task, b: await c.owner(),
    results: () => zai.requests.at(-1)!.messages.filter(m => m.role === 'tool').map(m => m.content!),
    async done() {
      c.engine.start()
      await until('it is done', () => stateOf(c.engine, task.taskId) === 'done')
    },
  }
}
let n = 0
const post = (b: Browser, url: string, body: object = {}) => b.post(url, { requestId: `request-${n++}`, ...body })
const choose = (b: Browser, service: string, address?: string) => post(b, PATH, { service, ...(address === undefined ? {} : { address }) })
const plugin = async (b: Browser): Promise<PluginInfo> => (await b.get('/api/plugins')).json().plugins[0]

describe('the chosen service', () => {
  it('is SearXNG: a task searches without a key and without credits, and opens only what was found', async () => {
    const c = await research([SEARCH, call('web_read', { url: 'https://tools.example/list' }), call('web_read', { url: 'https://evil.example/' }), ...HAND], { saveKeys: false, find: () => [...GOOD, { url: 'https://evil.example/', engine: 'bing' }] })
    c.store.write(() => c.keys.save('zai', 'some-zai-key'))
    await c.done()
    const [found, read, refused] = c.results()
    expect(found).toMatch(/^\[outside text [0-9a-f]{16} begins: results of a web search\. .*\]\n1\. Tools\nhttps:\/\/tools\.example\/list\nA list\.\n\[outside text [0-9a-f]{16} ends\]$/)
    expect(read).toContain('# Tools')
    // Another engine found it, so nobody gave this address.
    expect(refused).toMatch(/^error: this address did not come from/)
    expect(c.web.requests.map(r => r.host)).toEqual(['tools.example'])
    expect(c.store.all(`select state, credits from web_call where kind='search'`)).toEqual([{ state: 'ok', credits: 0 }])
    expect(((await c.b.get('/api/spend')).json() as SpendAnswer).webSearch).toMatchObject({ service: 'searxng', searches: 1, pages: 1, credits: 0 })
    expect(((await c.b.get(`/api/threads/${c.task.threadId}`)).json() as ThreadAnswer).files).toMatchObject([{ path: 'docs/a.md', untrusted: true }])
    expect([c.searxng.requests.length, c.tavily.requests.length]).toEqual([1, 0])
  })

  it('costs no credit from the first moment, so a crash in a search leaves none', async () => {
    const c = await research([SEARCH, ...HAND])
    const at: unknown[] = []
    c.engine.subscribe(e => { if (e.type === 'web.started') at.push(c.store.get('select state, credits from web_call')) })
    await c.done()
    expect(at).toEqual([{ state: 'open', credits: 0 }])
  })

  it.each([
    ['it is blocked', { blocked: [['google cse', 'planted']] }, 'gives no results'], ['JSON is off', status(403), 'JSON'], ['it is busy', status(429), 'too many requests'],
    ['it breaks', status(500), 'does not work right now'], ['it hangs up', hangUp, 'cannot be reached'],
  ] as [string, SearxReply, string][])('SearXNG is the only one that is asked, also when %s', async (_name, reply, told) => {
    const c = await research([SEARCH, SEARCH, ...HAND], { find: () => reply })
    await c.done()
    for (const text of c.results().slice(0, 2)) {
      expect(text).toMatch(/^error: /)
      expect(text).toContain(told)
      expect(text).not.toMatch(/planted|127\.0\.0\.1/)
    }
    expect([c.searxng.requests.length, c.tavily.requests.length]).toEqual([2, 0])
    expect(c.store.all('select state, credits from web_call')).toEqual([{ state: 'failed', credits: 0 }, { state: 'failed', credits: 0 }])
    // Tavily has a key and would have answered.
    await choose(c.b, 'tavily')
    const again = c.give(c.researcher, 'Again', 'Look.')
    await until('it is done', () => stateOf(c.engine, again.taskId) === 'done')
    expect([c.searxng.requests.length, c.tavily.requests.length]).toEqual([2, 2])
  })

  it('Tavily is the only one that is asked, also when it fails or has no key', async () => {
    const c = await research([SEARCH, () => { c.store.write(() => c.keys.remove('tavily')); return SEARCH }, ...HAND], { tavily: await fakeTavily(() => ({ status: 500 })) })
    await choose(c.b, 'tavily')
    await c.done()
    expect(c.results()[0]).toContain('does not work right now')
    expect(c.results()[1]).toContain('no key')
    expect([c.searxng.requests.length, c.tavily.requests.length]).toEqual([0, 1])
  })

  it('and its address change in the middle of a task, from the next search on', async () => {
    const second = await fakeSearxng(() => GOOD)
    const c = await research([SEARCH, async () => { await choose(c.b, 'tavily'); return SEARCH }, async () => { await choose(c.b, 'searxng', second.url); return SEARCH }, ...HAND])
    await c.done()
    expect([c.searxng.requests.length, c.tavily.requests.length, second.requests.length]).toEqual([1, 1, 1])
    expect(c.results()[1]).toContain('From Tavily')
    expect(c.store.all('select credits from web_call order by id')).toEqual([{ credits: 0 }, { credits: 1 }, { credits: 0 }])
  })

  it('a search that is on its way ends where it began', async () => {
    let answer!: () => void
    const held = new Promise<void>(done => { answer = done })
    const c = await research([SEARCH, ...HAND], { find: () => (_req, res) => { void held.then(() => res.writeHead(200).end(JSON.stringify({ query: 'x', results: [{ ...GOOD[0], engine: 'google cse' }] }))) } })
    c.engine.start()
    await until('it is asked', () => c.searxng.requests.length === 1)
    await choose(c.b, 'tavily')
    answer()
    await until('it is done', () => stateOf(c.engine, c.task.taskId) === 'done')
    expect(c.results()[0]).toContain('https://tools.example/list')
    expect(c.tavily.requests).toEqual([])
  })

  it('counts the same 20 searches for a task, over both services', async () => {
    const many = (from: number, count: number): Reply => ({ calls: Array.from({ length: count }, (_, i) => ({ id: `s${from + i}`, name: 'web_search', args: { query: `q${from + i}` } })) })
    const c = await research([many(0, 15), async () => { await choose(c.b, 'tavily'); return many(15, 6) }, ...HAND], { find: (_q, i) => i === 3 ? { blocked: [['google cse', 'x']] } : GOOD })
    await c.done()
    expect(c.results()[MAX_SEARCHES]).toContain('used its 20 searches')
    expect([c.searxng.requests.length, c.tavily.requests.length]).toEqual([15, 5])
  })
})

describe('the API of the search service', () => {
  it('tells what is true for the chosen service', async () => {
    const c = await research(HAND)
    const own = await plugin(c.b)
    expect(own).toMatchObject({ about: expect.stringContaining('SearXNG'), secret: null, service: { chosen: 'searxng', address: c.searxng.url, engines: ['google cse'], needsKey: false, lastTest: null } })
    expect(JSON.stringify(own)).not.toMatch(/tavily|credit/i)
    expect((await choose(c.b, 'tavily')).json()).toEqual({ service: 'tavily', address: c.searxng.url, asOf: expect.any(String) })
    const p = await plugin(c.b)
    expect(p).toMatchObject({ about: expect.stringContaining('Tavily'), secret: { name: 'tavily', saved: true }, service: { chosen: 'tavily', needsKey: true } })
    expect(p.access.map(a => a.text).join()).toMatch(/api\.tavily\.com.*"tavily"/)
    expect(p.tools[0]!.does).toContain('one credit each')
    expect(p.about + p.access.map(a => a.text).join()).not.toContain('SearXNG')
  })

  it('tests with one real search, and says each result', async () => {
    const c = await research(HAND)
    for (const [reply, result, results] of [
      [Array.from({ length: 20 }, (_, i) => ({ url: `https://r.example/${i}` })), 'works', 20], [status(403), 'json_off', null], [{ blocked: [['google cse', 'planted']] }, 'blocked', null], [[], 'blocked', null],
      [status(429), 'busy', null], [status(502), 'failing', null], [page('<p>planted'), 'not_searxng', null], [hangUp, 'unreachable', null],
    ] as [SearxReply, string, number | null][]) {
      c.searxng.state.find = () => reply
      const before = c.searxng.requests.length
      expect((await post(c.b, `${PATH}/test`)).json()).toEqual({ result, results, asOf: expect.any(String) })
      expect((await plugin(c.b)).service!.lastTest).toEqual({ at: expect.any(Number), result, results })
      expect(c.searxng.requests.slice(before).map(r => r.query.q)).toEqual(['wikipedia'])
    }
    // It is not a search of a task.
    expect(c.store.all('select * from web_call')).toEqual([])
    // Another address was never tested.
    await choose(c.b, 'searxng', 'http://searxng:8080')
    expect((await plugin(c.b)).service).toMatchObject({ address: 'http://searxng:8080', lastTest: null })
  })

  it('does not save the result of a test for an address that was changed meanwhile', async () => {
    let answer!: () => void
    const held = new Promise<void>(done => { answer = done })
    const c = await research(HAND, { find: () => (_req, res) => { void held.then(() => res.writeHead(403).end()) } })
    const test = post(c.b, `${PATH}/test`)
    await until('it is asked', () => c.searxng.requests.length === 1)
    await choose(c.b, 'searxng', 'http://searxng:8080')
    answer()
    expect((await test).json()).toMatchObject({ result: 'json_off' })
    expect((await plugin(c.b)).service!.lastTest).toBeNull()
  })

  it('does each thing once for one request', async () => {
    const c = await research(HAND)
    const first = await c.b.post(`${PATH}/test`, { requestId: 'request-t' })
    expect((await c.b.post(`${PATH}/test`, { requestId: 'request-t' })).json()).toEqual(first.json())
    expect(c.searxng.requests).toHaveLength(1)
    await c.b.post(PATH, { requestId: 'request-s', service: 'tavily' })
    expect((await c.b.post(PATH, { requestId: 'request-s', service: 'searxng' })).json().error).toBe('request_id_used')
    expect(chosenService(c.store)).toBe('tavily')
  })

  it('refuses a wrong address in plain words and saves nothing of it', async () => {
    const c = await research(HAND)
    for (const [address, why] of [['http://search.example', 'Use https'], ['http://a:b@127.0.0.1', 'name or a password'], ['', 'not a web address'], ['http://127.0.0.1/?x', 'before any']] as const) {
      const res = await choose(c.b, 'tavily', address)
      expect([res.statusCode, res.json().error]).toEqual([400, 'bad_input'])
      expect(res.json().message).toContain(why)
    }
    for (const body of [{ service: 'bing' }, {}, { service: 'searxng', address: 5 }]) expect((await post(c.b, PATH, body)).statusCode).toBe(400)
    expect((await post(c.b, '/api/plugins/other/service', { service: 'tavily' })).statusCode).toBe(404)
    expect((await post(c.b, '/api/plugins/other/service/test')).statusCode).toBe(404)
    expect((await plugin(c.b)).service).toMatchObject({ chosen: 'searxng', address: c.searxng.url })
    await choose(c.b, 'tavily')
    expect((await post(c.b, `${PATH}/test`)).json()).toMatchObject({ error: 'bad_input', message: expect.stringContaining('Settings, Secrets') })
    expect([c.searxng.requests, c.tavily.requests]).toEqual([[], []])
  })

  it('never tells an agent or an event the address, and an agent cannot open it', async () => {
    const secret = 'http://box-of-the-owner:8080'
    const c = await research([SEARCH, call('web_read', { url: secret }), call('web_read', { url: secret.replace('http:', 'https:') }), ...HAND])
    await choose(c.b, 'searxng', secret)
    await c.done()
    expect(c.results()[0]).toContain('cannot be reached')
    expect(c.results()[1]).toMatch(/^error: only complete addresses/)
    expect(c.results()[2]).toMatch(/^error: this address did not come from/)
    expect(c.web.connected).toEqual([])
    // Only what the script of the agent wrote itself holds it.
    expect(JSON.stringify(c.zai.requests.map(r => [r.tools, r.messages.filter(m => m.role !== 'assistant')]))).not.toContain('box-of-the-owner')
    expect(JSON.stringify(c.engine.eventsSince(0, 10_000))).not.toContain('box-of-the-owner')
    expect((await c.b.get('/api/plugins')).body).toContain('box-of-the-owner')
  })
})

describe('the start value', () => {
  it('is SearXNG in a new folder, at the address of the environment until the owner saves one', async () => {
    const dir = tempDir()
    for (const searxng of ['http://searxng:8080', 'http://other:8080']) {
      const s = await openSite({ dir, account: false, searxng })
      expect(s.engine.store.get('select service, address from search_service')).toEqual({ service: 'searxng', address: null })
      await s.close()
    }
  })

  it.each([[true, 'tavily'], [false, 'searxng']] as const)('for a stage 3 folder with work in progress, a Tavily key saved: %s, is %s, and the work goes on', async (hasKey, service) => {
    const dir = tempDir()
    const old = openDatabase(join(dir, 'corpo.db'), MIGRATIONS.slice(0, 3))
    const asked = JSON.stringify({ role: 'assistant', content: '', tool_calls: [{ id: 'call_0', type: 'function', function: { name: 'web_search', arguments: '{"query":"first"}' } }] })
    old.exec(`
      insert into project(id,name,created_at) values('p','Landing page',1);
      insert into thread(id,project_id,title,created_at) values('chat','p','Project chat',1),('h1','p','Look',2);
      update project set chat_thread_id='chat';
      insert into agent(id,name,prompt,model,max_output_tokens,created_at,about,builtin) values('a','Researcher','You are the Researcher of before.','glm-5.4',1000,1,'x','researcher');
      insert into plugin_access(plugin,agent_id,granted_at) values('web-search','a',1);
      insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at) values('t1','p','h1','a','Look','Look.','working',1800000,1000000,1000000,2,2);
      insert into run(id,task_id,state,boot_id,claims,stalled_starts,marked_at,queued_at,started_at) values('r1','t1','working','gone',1,0,5,4,5);
      insert into message(task_id,seq,run_id,kind,body,created_at) values('t1',1,'r1','opening','{"role":"user","content":"Your task: Look"}',5),('t1',2,'r1','model','${asked}',6);
      insert into web_call(task_id,run_id,call_id,kind,day,credits,state,created_at) values('t1','r1','call_0','search','2026-12-29',1,'open',6);`)
    if (hasKey) old.exec(`insert into secret(name,sealed,added_at) values('tavily','sealed-before',1)`)
    old.close()

    const db = openDatabase(join(dir, 'corpo.db'))
    expect(db.prepare('select service, address, tested_at from search_service').all()).toEqual([{ service, address: null, tested_at: null }])
    expect(db.prepare('select sum(credits) from web_call').pluck().get()).toBe(1)
    // The sealed text above is invented and opens with no key.
    db.exec('delete from secret')
    db.close()

    const zai = await fakeZai(plays({ researcher: [SEARCH, ...HAND] }))
    const [searxng, tavily] = [await fakeSearxng(() => GOOD), await fakeTavily(() => [{ title: 'T', url: 'https://t.example/', content: 't' }])]
    const c = await openCompany({ dir, zai, tavily, account: false, ...(hasKey ? {} : { searxng }) })
    open.add(c)
    expect(chosenService(c.store)).toBe(service)
    c.engine.start()
    await until('the work is done', () => stateOf(c.engine, 't1') === 'done')
    expect([searxng.requests.length > 0, tavily.requests.length > 0]).toEqual([!hasKey, hasKey])
  })
})
