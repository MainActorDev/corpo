// Live updates over real connections.
import { request, type IncomingMessage } from 'node:http'
import { connect, createServer, type AddressInfo } from 'node:net'
import { ProviderError } from '@mainactordev/steward'
import { afterEach, describe, expect, it } from 'vitest'
import type { CatalogueAnswer, HomeAnswer, LiveChange, Read } from '../src/api-types.ts'
import { fieldsOf, makeAgent, mustAgent, pauseAgent, removeAgent, saveAgent } from '../src/engine/agents.ts'
import { endRest, startRest } from '../src/engine/backup.ts'
import type { Engine } from '../src/engine/engine.ts'
import { addSchedule, changeSchedule, fieldsOfSchedule, mustSchedule, removeSchedule, runNow, switchSchedule } from '../src/engine/schedules.ts'
import { removeSkill, setUse } from '../src/engine/skills.ts'
import { IDLE_MS } from '../src/accounts/sessions.ts'
import { fixed, GLM, PLAIN, ZAI } from './support/models.ts'
import { openCompany } from './support/company.ts'
import { call, closeFakes, fakeTavily, fakeZai, finish, plays, step, turns, work } from './support/fakes.ts'
import { standIn, taskTitle } from './support/model.ts'
import { pluginFiles, shelf, yesTo } from './support/plugins.ts'
import { addAgent, seedChain, stateOf, until } from './support/setup.ts'
import { fakeDocker, toolSite } from './support/tools.ts'
import { openSite, signedIn, type Browser, type Site, type SiteOptions } from './support/web.ts'
import { packed } from './support/zip.ts'

const open = new Set<{ close(): Promise<void> }>()
afterEach(async () => {
  for (const s of open) await s.close()
  open.clear()
  await closeFakes()
})

const freePort = () => new Promise<number>(resolve => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as AddressInfo
    probe.close(() => resolve(port))
  })
})

async function site(options: SiteOptions = {}): Promise<Site & { port: number }> {
  const port = await freePort()
  const s = await openSite({ origin: `http://127.0.0.1:${port}`, ...options })
  open.add(s)
  await s.app.listen({ host: '127.0.0.1', port })
  return { ...s, port }
}

interface Message { id: string | undefined; event: string; data: unknown }

/** What EventSource does in a browser, with a cut that the test can make. */
function follow(port: number, cookie: string, options: { after?: string | undefined; lastEventId?: string | undefined; onMessage?: (m: Message) => void } = {}) {
  const stream = { status: 0, body: '', messages: [] as Message[], comments: 0, closed: false, cut: () => { req.destroy() } }
  let rest = ''
  const req = request({
    port, host: '127.0.0.1', path: `/api/live${options.after === undefined ? '' : `?after=${options.after}`}`,
    headers: { cookie, ...(options.lastEventId === undefined ? {} : { 'last-event-id': options.lastEventId }) },
  }, (res: IncomingMessage) => {
    stream.status = res.statusCode ?? 0
    res.setEncoding('utf8').on('data', (text: string) => {
      stream.body += text
      const blocks = (rest + text).split('\n\n')
      rest = blocks.pop()!
      for (const block of blocks) {
        const field = (name: string) => new RegExp(`^${name}: (.*)$`, 'm').exec(block)?.[1]
        if (block.startsWith(':')) stream.comments++
        const event = field('event')
        if (!event) continue
        const message = { id: field('id'), event, data: JSON.parse(field('data')!) as unknown }
        stream.messages.push(message)
        options.onMessage?.(message)
      }
    }).on('error', () => {}).on('close', () => { stream.closed = true })
  })
  req.on('error', () => { stream.closed = true }).end()
  return stream
}
const ids = (s: { messages: Message[] }) => s.messages.map(m => Number(m.id))
const makeEvents = (engine: Engine, n: number) => engine.store.write(() => { for (let i = 0; i < n; i++) engine.store.event('run.queued', {}) })
const isOpen = (s: { status: number }) => until('the stream is open', () => s.status === 200)

describe('the live stream', () => {
  it('sends every event after the given one, with ids and never text', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    const { compare } = seedChain(s.engine)
    const all = s.engine.eventsSince(0).map(e => e.id)
    const stream = follow(s.port, cookie, { after: String(all[1]) })
    await until('the old events are there', () => stream.messages.length === all.length - 2)
    s.engine.sendOwnerMessage(compare.threadId, 'private words')
    await until('the new event is there', () => stream.messages.length === all.length - 1)
    expect(ids(stream)).toEqual(s.engine.eventsSince(all[1]!).map(e => e.id))
    const change = stream.messages.at(-1)!.data as LiveChange
    const projectId = s.engine.store.get<{ id: string }>('select id from project')!.id
    expect(change).toEqual({ id: stream.messages.at(-1)!.id, at: expect.any(Number), type: 'post.created', projectId, threadId: compare.threadId, taskId: compare.taskId, runId: null, changed: [`/api/threads/${compare.threadId}`] })
    expect(stream.body).not.toMatch(/private words|Landing page|SCRIPT/)
  })

  it('starts with what comes next when no event is given', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    makeEvents(s.engine, 5)
    const stream = follow(s.port, cookie)
    await isOpen(stream)
    makeEvents(s.engine, 1)
    await until('the event is there', () => stream.messages.length > 0)
    expect(ids(stream)).toEqual([6])
  })

  it('loses and doubles nothing over many lost connections', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    const got: number[] = []
    for (let round = 0; round < 12; round++) {
      // The browser repeats the first address, so "after" is old and its own header must win.
      const stream = follow(s.port, cookie, { after: '0', lastEventId: got.length ? String(got.at(-1)) : undefined, onMessage: m => got.push(Number(m.id)) })
      const goal = got.length + 1
      makeEvents(s.engine, 7)
      await until('something came', () => got.length >= goal)
      stream.cut()
      makeEvents(s.engine, 3)
      await until('it is cut', () => stream.closed)
    }
    follow(s.port, cookie, { lastEventId: String(got.at(-1)), onMessage: m => got.push(Number(m.id)) })
    await until('everything is there', () => got.at(-1) === s.engine.store.lastEventId())
    expect(got).toEqual(Array.from({ length: 120 }, (_, i) => i + 1))
  })

  it('asks for a fresh start when too much was missed, or the number is from another database', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    makeEvents(s.engine, 1000)
    const exact = follow(s.port, cookie, { after: '0' })
    await until('all 1000 came', () => exact.messages.length === 1000)
    expect(exact.messages.some(m => m.event === 'reset')).toBe(false)
    makeEvents(s.engine, 1)
    for (const after of ['0', '5000']) {
      const stream = follow(s.port, cookie, { after })
      await until('the reset came', () => stream.messages.length === 1)
      expect(stream.messages).toEqual([{ id: '1001', event: 'reset', data: {} }])
      // It goes on from there.
      const next = s.engine.store.lastEventId() + 1
      if (after === '5000') {
        makeEvents(s.engine, 1)
        await until('the next event came', () => stream.messages.length === 2)
        expect(ids(stream)).toEqual([1001, next])
      }
    }
  })

  it('refuses a broken number and the eleventh stream of a session', async () => {
    const s = await site()
    const b = await signedIn(s)
    expect((await b.get('/api/live?after=x')).json().error).toBe('bad_input')
    const streams = Array.from({ length: 10 }, () => follow(s.port, b.cookie))
    await until('all are open', () => streams.every(x => x.status === 200))
    expect((await b.get('/api/live')).json().error).toBe('too_many_streams')
    const other = follow(s.port, (await signedIn(s, 1)).cookie)
    await isOpen(other)
    streams[0]!.cut()
    await until('its place is free', () => s.app.live.size === 10)
    await isOpen(follow(s.port, b.cookie))
  })

  it('ends when its session ends: by the owner at once, by time at the next check', async () => {
    const time = { at: Date.now() }
    const s = await site({ now: () => time.at, live: { heartbeatMs: 20 } })
    const [a, b] = [await signedIn(s), await signedIn(s, 1)]
    const [first, second] = [follow(s.port, a.cookie), follow(s.port, b.cookie)]
    await until('both get the regular sign of life', () => first.comments > 1 && second.comments > 1)
    await a.post('/api/sessions/end-others')
    await until('the ended one is closed', () => second.closed)
    expect(first.closed).toBe(false)
    // Nothing is asked and no event happens. Only the regular check can notice this.
    time.at += IDLE_MS
    await until('the expired one is closed', () => first.closed)
    expect(s.app.live.size).toBe(0)
  })

  it('gives no event to a session that is over, even before the next check', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    const stream = follow(s.port, cookie)
    await isOpen(stream)
    s.engine.store.write(() => s.engine.store.run('delete from session'))
    makeEvents(s.engine, 1)
    await until('it is closed', () => stream.closed)
    expect(stream.messages).toEqual([])
  })

  it('drops a reader that does not read, and keeps the others', async () => {
    const s = await site({ live: { maxWaitingBytes: 100_000 } })
    const { cookie } = await signedIn(s)
    const good = follow(s.port, cookie)
    await isOpen(good)
    const slow = connect(s.port, '127.0.0.1')
    slow.on('error', () => {}).pause()
    slow.write(`GET /api/live HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nCookie: ${cookie}\r\n\r\n`)
    await until('both are open', () => s.app.live.size === 2)
    let made = 0
    // First the buffers of the operating system fill up, then ours.
    while (s.app.live.size === 2 && made < 100_000) {
      makeEvents(s.engine, 100)
      made += 100
      await until('the good reader keeps up', () => good.messages.length === made)
    }
    expect(made).toBeLessThan(100_000)
    makeEvents(s.engine, 1)
    await until('the good one still gets events', () => good.messages.length === made + 1)
    expect(s.app.live.size).toBe(1)
    slow.destroy()
  })

  it('does not hold up a shutdown', async () => {
    const s = await site()
    const { cookie } = await signedIn(s)
    const stream = follow(s.port, cookie)
    await isOpen(stream)
    await s.close()
    await until('it is closed', () => stream.closed)
  })
})

/** What the page of a plugin can read. */
const PLUGIN_READS = [['list_briefs', {}], ['get_brief', { id: 'brief-1' }], ['my_schedules', {}]] as const

/** Keeps answers the way the web app does: loads each once, then loads again only what an event says has changed. */
class Page {
  readonly answers = new Map<string, Read>()
  cuts = 0
  loads = 0
  readonly #port: number
  readonly #browser: Browser
  #last: string | undefined
  #stream: ReturnType<typeof follow> | undefined
  #work: Promise<void> = Promise.resolve()
  #sinceCut = 0

  constructor(port: number, browser: Browser) {
    this.#port = port
    this.#browser = browser
  }

  async load(url: string): Promise<void> {
    this.loads++
    if (url.endsWith('/data')) return this.#loadData(url)
    const res = await fetch(`http://127.0.0.1:${this.#port}${url}`, { headers: { cookie: this.#browser.cookie } })
    if (res.status !== 200) throw new Error(`${url}: ${res.status}`)
    this.answers.set(url, await res.json() as Read)
  }

  /** There is nothing at this address. It is the sign that the page of a plugin has to ask again. */
  async #loadData(url: string): Promise<void> {
    const answers = await Promise.all(PLUGIN_READS.map(async ([tool, args]) => {
      const res = await this.#browser.post(url.replace(/data$/, 'call'), { tool, args })
      return res.json() as { asOf?: string }
    }))
    // A call that is refused has no number, and is then as old as the newest event that was asked for.
    const numbers = answers.flatMap(a => a.asOf === undefined ? [] : [Number(a.asOf)])
    this.answers.set(url, { answers: answers.map(({ asOf: _asOf, ...rest }) => rest), asOf: String(numbers.length ? Math.min(...numbers) : 0) } as Read)
  }

  /** Cuts the connection by itself after a few events, each time after another number of them. */
  connect(after?: string): void {
    this.#last ??= after ?? String(Math.min(...[...this.answers.values()].map(a => Number(a.asOf))))
    const stream = this.#stream = follow(this.#port, this.#browser.cookie, {
      lastEventId: this.#last,
      onMessage: m => {
        if (stream !== this.#stream) return
        this.#last = m.id
        if (m.event === 'change') this.#change(m.data as LiveChange)
        if (++this.#sinceCut < 3 + this.cuts % 5) return
        this.#sinceCut = 0
        this.cuts++
        this.#stream = undefined
        stream.cut()
        setTimeout(() => this.connect(), this.cuts % 4 * 5)
      },
    })
  }

  #change(c: LiveChange): void {
    this.#work = this.#work.then(async () => {
      for (const url of c.changed) {
        const known = this.answers.get(url)
        if (known && Number(known.asOf) < Number(c.id)) await this.load(url)
      }
    })
  }

  /** Everything up to this event has been worked in. */
  async reaches(eventId: number): Promise<void> {
    await until(`event ${eventId} arrives`, () => Number(this.#last) >= eventId)
    await this.#work
  }

  stop(): void {
    const stream = this.#stream
    this.#stream = undefined
    stream?.cut()
  }
}

describe('a page that follows live updates', () => {
  it('shows exactly what a fresh page shows, through a whole project with lost connections', async () => {
    let failures = 0
    const s = await site({
      engine: {
        modelFor: () => fixed(standIn(async messages => {
          await new Promise(r => setTimeout(r, 3))
          // One call fails and is tried again, and one agent first reads a file that is not there.
          if (taskTitle(messages) === 'second' && failures++ === 0) throw new ProviderError('busy', 'PROVIDER_UNAVAILABLE', 503, true)
          if (taskTitle(messages) === 'first' && messages.length === 2) return { message: { role: 'assistant', content: 'Is there an old one?', tool_calls: [{ id: 'none', type: 'function', function: { name: 'read_file', arguments: '{"path":"old.md"}' } }] } }
          return undefined
        })),
      },
    })
    const b = await signedIn(s)
    const agentId = addAgent(s.engine)
    const projectId = s.engine.createProject('Landing page')
    const t = s.engine.createTasks(projectId, [
      { key: 'first', agentId, title: 'first', instructions: 'SCRIPT list write:a.md write:a.md hand_in' },
      { key: 'second', agentId, title: 'second', instructions: 'SCRIPT read:a.md ask write:b.md hand_in', needs: ['first'] },
      { key: 'third', agentId, title: 'third', instructions: 'SCRIPT text ask write:c.md hand_in' },
      { key: 'fourth', agentId, title: 'fourth', instructions: 'SCRIPT hand_in', needs: ['second', 'third'] },
    ])
    const page = new Page(s.port, b)
    const threads = Object.values(t).map(x => `/api/threads/${x.threadId}`)
    const urls = ['/api/projects', `/api/projects/${projectId}`, `/api/projects/${projectId}/posts`, `/api/projects/${projectId}/requests`, '/api/questions', '/api/home', '/api/agents', `/api/agents/${agentId}`, '/api/limits', '/api/spend', ...threads]
    // Work already goes on while the page loads, one answer after the other.
    s.engine.start()
    for (const url of urls) await page.load(url)
    page.connect()

    const compare = async (when: string) => {
      await page.reaches(s.engine.store.lastEventId())
      for (const url of urls) {
        const { asOf: _fresh, ...fresh } = (await b.get(url)).json()
        const { asOf: _kept, ...kept } = page.answers.get(url)!
        // The clock of the server is read with the page only.
        expect({ ...kept, day: null }, `${when}: ${url}`).toEqual({ ...fresh, day: null })
      }
    }

    s.engine.sendOwnerMessage(t.first!.threadId, 'Keep it short')
    await b.post(`/api/projects/${projectId}/posts`, { requestId: 'request-1', text: 'How is it going?' })
    await until('two questions are open', () => s.engine.openQuestions().length === 2)
    await compare('two questions are open')

    const question = (taskId: string) => s.engine.openQuestions().find(q => q.taskId === taskId)!.id
    s.engine.sendOwnerMessage(t.second!.threadId, 'Blue is nice')
    await b.post(`/api/questions/${question(t.second!.taskId)}/answer`, { requestId: 'request-2', answer: 'Blue' })
    await until('the second task is done', () => stateOf(s.engine, t.second!.taskId) === 'done')
    await compare('the second task is done')

    await b.post(`/api/tasks/${t.third!.taskId}/stop`, { requestId: 'request-3' })
    await compare('the third task is stopped')
    page.stop()

    expect(page.cuts).toBeGreaterThan(8)
    expect(['first', 'second', 'third', 'fourth'].map(k => stateOf(s.engine, t[k]!.taskId))).toEqual(['done', 'done', 'stopped', 'waiting'])
    const types = new Set(s.engine.eventsSince(0, 10_000).map(e => e.type))
    for (const type of ['spend.kept', 'question.answered', 'task.blocked', 'post.delivered', 'file.saved']) expect(types).toContain(type)
  })
  it('does the same for the coordinator and every settings page', async () => {
    let calls = 0
    const zai = await fakeZai(r => {
      // One call is refused, one is cut, so that every kind of cost is seen.
      if (++calls === 2) return { status: 429, code: '1302' }
      if (calls === 4) return { ...call('list_files'), cut: 'hard' }
      return plays({
        coordinator: turns([call('ask_owner', { question: 'Sure?' }), step(work('Researcher', 'Look'))], [r => r.messages[1]!.content!.includes('new messages') ? call('ask_owner', { question: 'And now?' }) : finish()]),
        researcher: [call('web_search', { query: 'x' }), call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')],
      })(r)
    })
    const tavily = await fakeTavily(() => [{ title: 'A', url: 'https://a.example/', content: 'a' }])
    const port = await freePort()
    const c = await openCompany({ zai, tavily, origin: `http://127.0.0.1:${port}` })
    open.add(c)
    await c.app.listen({ host: '127.0.0.1', port })
    const b = await c.owner()
    const { projectId } = (await b.post('/api/projects', { requestId: 'request-1', name: 'p', goal: 'g' })).json()
    const page = new Page(port, b)
    const urls = ['/api/projects', `/api/projects/${projectId}`, `/api/projects/${projectId}/posts`, `/api/projects/${projectId}/requests`, '/api/questions', '/api/home', '/api/keys', '/api/models', '/api/limits', '/api/spend', '/api/plugins', '/api/agents', ...[c.coordinator, c.researcher, c.manager].map(id => `/api/agents/${id}`)]
    c.engine.start()
    for (const url of urls) await page.load(url)
    page.connect()
    const compare = async (when: string) => {
      await page.reaches(c.store.lastEventId())
      for (const url of urls) {
        const { asOf: _fresh, ...fresh } = (await b.get(url)).json()
        const { asOf: _kept, ...kept } = page.answers.get(url)!
        // When a key was last used, and the clock of the server, are read with the page only.
        const plain = (x: object) => JSON.parse(JSON.stringify(x, (k, v: unknown) => k === 'lastUsedAt' || k === 'keyUsedAt' || (k === 'day' && typeof v === 'object') ? null : v)) as unknown
        expect(plain(kept), `${when}: ${url}`).toEqual(plain(fresh))
      }
    }
    const say = (n: string) => b.post(`/api/projects/${projectId}/posts`, { requestId: `request-${n}`, text: 'Look at it' })
    await say('2')
    await until('it asks', () => c.engine.openQuestions().length === 1)
    await say('3')
    await compare('the coordinator asks')
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Yes')
    await until('the next one asks', () => c.engine.openQuestions().length === 1 && c.store.get(`select 1 from task where title='Look' and state='done'`) !== undefined)
    await compare('a thread is finished')
    const routing = c.store.get<{ id: string }>(`select id from task where routing=1 and state='needs_you'`)!.id
    await b.post(`/api/tasks/${routing}/stop`, { requestId: 'request-4' })
    // The end of the step still waited for a turn, and that one comes now.
    await until('the last turn is done', () => c.store.get(`select 1 from task where state not in ('done','stopped')`) === undefined)
    expect(c.store.all('select state from work_request')).toEqual([{ state: 'finished' }])
    await compare('the routing is stopped')
    const researcher = c.researcher
    for (const [url, body] of [
      [`/api/models/${c.first().model}/test`, {}], [`/api/providers/${c.first().provider}`, { provider: ZAI, key: 'another-key-1' }],
      ['/api/models', { providerId: c.first().provider, model: { ...PLAIN, price: null } }], ['/api/models/choose', { agentId: researcher, modelId: 'the second' }], ['/api/models/choose-backup', { agentId: null, backup: 'the second' }], ['/api/keys/tavily/remove', {}], ['/api/limits', { limits: { atOnce: 2, timeZone: 'Asia/Jakarta' } }],
      ['/api/plugins/web-search/access', { agentId: researcher, allowed: false }],
      ['/api/plugins/web-search/service', { service: 'searxng', address: 'http://127.0.0.1:9' }], ['/api/plugins/web-search/service/test', {}],
      ['/api/agents', { name: 'Copywriter', about: 'Writes.', prompt: 'Write.', department: 'Marketing', modelId: null, plugins: ['web-search'], limits: { ms: null, tokens: null, micros: null } }],
      [`/api/agents/${researcher}`, { basedOn: 1, name: 'Analyst', about: 'Finds.', prompt: 'Find.', department: '', maxOutputTokens: 5000, limits: { ms: 60_000, tokens: null, micros: null } }],
      [`/api/agents/${researcher}/restore`, { basedOn: 2, version: 1 }], [`/api/agents/${researcher}/pause`, { paused: true }],
    ] as const) {
      const second = 'modelId' in body ? { modelId: c.models.models()[1]!.id } : 'backup' in body ? { backup: c.models.models()[1]!.id } : {}
      expect((await b.post(url, { requestId: `request-${url.replace(/\W/g, '-')}`, ...body, ...second })).statusCode).toBe(200)
      await compare(url)
    }
    page.stop()
    expect(page.cuts).toBeGreaterThan(4)
  })

  it('does the same for a task that goes on with its backup, comes back and switches again', async () => {
    let fails = true
    const zai = await fakeZai(() => fails ? { status: 402 } : call('write_file', { path: 'a.md', content: 'x' }))
    const reserve = await fakeZai(() => fails ? { status: 401 } : call('ask_owner', { question: 'Sure?' }))
    const port = await freePort()
    const c = await openCompany({ zai, origin: `http://127.0.0.1:${port}` })
    open.add(c)
    await c.app.listen({ host: '127.0.0.1', port })
    const b = await c.owner()
    const { modelId } = c.store.write(() => c.models.addProvider({ ...ZAI, name: 'Reserve', address: reserve.baseUrl }, 'reserve-key-1', PLAIN))
    c.store.write(() => c.models.chooseBackup(null, modelId!))
    const t = c.give(c.manager, 'Write', 'x')
    const page = new Page(port, b)
    const urls = [`/api/projects/${t.projectId}`, `/api/threads/${t.threadId}`, '/api/questions', '/api/home', '/api/models', '/api/limits', '/api/agents', `/api/agents/${c.manager}`, '/api/spend']
    for (const url of urls) await page.load(url)
    page.connect()
    const compare = async (when: string) => {
      await page.reaches(c.store.lastEventId())
      for (const url of urls) {
        const plain = ({ asOf: _asOf, day: _day, ...rest }: Record<string, unknown>) => JSON.parse(JSON.stringify(rest, (k, v: unknown) => k === 'keyUsedAt' ? null : v)) as unknown
        expect(plain(page.answers.get(url) as never), `${when}: ${url}`).toEqual(plain((await b.get(url)).json()))
      }
    }
    c.engine.start()
    await until('both have failed', () => c.engine.openQuestions().length === 1)
    await compare('both have failed')
    expect((page.answers.get('/api/models') as unknown as { models: { rest: unknown }[] }).models[0]!.rest).not.toBeNull()
    fails = false
    c.engine.setLimits({ runMicros: 50_000_000 })
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'more')
    await until('the first one works again', () => c.store.get('select 1 from file_version') !== undefined)
    c.store.write(() => c.models.removeKey(c.first().provider))
    await until('the backup asks', () => c.engine.openQuestions().length === 1)
    await compare('the backup asks')
    expect(page.answers.get(`/api/threads/${t.threadId}`)).toMatchObject({ task: { backup: { model: 'Plain 1', first: 'GLM-5.4', reason: 'no_key' } } })
    c.store.write(() => c.models.chooseBackup(c.manager, 'none'))
    await compare('there is no backup any more')
    expect(page.answers.get(`/api/threads/${t.threadId}`)).toMatchObject({ task: { backup: null } })
    page.stop()
  })

  it('does the same for everything on Home, in a new company and with two projects', async () => {
    const port = await freePort()
    // At noon, so that no day ends in the middle.
    const time = { at: Date.parse('2027-01-10T12:00:00Z') }
    const c = await openCompany({ origin: `http://127.0.0.1:${port}`, now: () => time.at, saveKeys: false, engine: { modelFor: () => fixed(standIn()) } })
    open.add(c)
    await c.app.listen({ host: '127.0.0.1', port })
    const { store, engine, models } = c
    const b = await c.owner()
    const page = new Page(port, b)
    await page.load('/api/home')
    page.connect()
    const shown = () => { const { asOf: _asOf, ...home } = page.answers.get('/api/home') as HomeAnswer; return home }
    /** Everything in here changes Home, so a step that changes nothing proves nothing. */
    const step = async (what: string, change: () => unknown) => {
      const before = shown()
      time.at += 1000
      await change()
      await until('nothing works', () => !store.get(`select 1 from run where state in ('queued','working')`))
      await page.reaches(store.lastEventId())
      const { asOf: _asOf, ...fresh } = (await b.get('/api/home')).json() as HomeAnswer
      const still = (h: typeof fresh) => ({ ...h, day: null })
      expect(still(shown()), what).toEqual(still(fresh))
      expect(still(fresh), `${what} changes Home`).not.toEqual(still(before))
    }
    const write = (fn: () => unknown) => () => { store.write(fn) }
    const agents = async (name: string) => {
      let id = ''
      await step(`${name}: a new agent`, write(() => { id = makeAgent(store, { name, prompt: 'x', model: '', maxOutputTokens: 1000 }) }))
      await step(`${name}: another name`, write(() => saveAgent(store, id, { ...fieldsOf(mustAgent(store, id)), name: `${name} 2` })))
      await step(`${name}: a pause`, write(() => pauseAgent(store, id, true)))
      await step(`${name}: its end`, write(() => pauseAgent(store, id, false)))
      return id
    }
    const limits = async () => {
      await step('places', () => engine.setLimits({ atOnce: engine.limits().atOnce - 1 }))
      await step('the limit of the day', () => engine.setLimits({ dayMicros: engine.limits().dayMicros + 1 }))
    }

    const first = await agents('First')
    await step('the agent is removed', write(() => removeAgent(store, first)))
    await limits()
    await step('a model', write(() => models.addProvider(ZAI, 'some-key-1', GLM)))
    await step('a model without a price', write(() => models.changeModel(c.first().model, { ...GLM, price: null })))
    await step('a rest', write(() => startRest(store, c.first().model, 'busy', 'x')))
    await step('another name of the model', write(() => models.changeModel(c.first().model, { ...GLM, name: 'Other' })))
    await step('the end of the rest', write(() => endRest(store, c.first().model)))

    engine.start()
    const projects: string[] = []
    for (const name of ['One', 'Two']) await step(name, () => { projects.push(engine.createProject(name)) })
    await limits()
    const worker = await agents('Second')
    for (const projectId of projects) {
      let id = ''
      await step('work with its cost', () => c.give(worker, 'Work', 'SCRIPT write:a.md hand_in', projectId))
      await step('a schedule', write(() => { id = addSchedule(store, projectId, { agentId: worker, title: 'Daily', instructions: 'SCRIPT write:b.md hand_in', time: '20:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } }); switchSchedule(store, id, true) }))
      await step('another time', write(() => { const s = mustSchedule(store, id); changeSchedule(store, id, s.version, { ...fieldsOfSchedule(s), time: '21:00' }) }))
      await step('run now', write(() => runNow(store, id)))
      await step('switched off', write(() => switchSchedule(store, id, false)))
      await step('switched on', write(() => switchSchedule(store, id, true)))
      await step('removed', write(() => removeSchedule(store, id)))
    }
    await step('a stopped task', () => engine.stopTask(c.give(worker, 'Stop', 'SCRIPT hand_in', projects[0]).taskId))
    page.stop()
    expect(page.cuts).toBeGreaterThan(4)
  })

  it('does the same for the tools of plugins and for Docker', async () => {
    const port = await freePort()
    const fake = fakeDocker({ hasImage: false })
    const c = await toolSite({ fake, origin: `http://127.0.0.1:${port}` })
    open.add(c)
    await c.app.listen({ host: '127.0.0.1', port })
    const urls = ['/api/containers', '/api/plugins', '/api/agents', `/api/agents/${c.manager}`]
    const [page, fresh] = [new Page(port, c.b), new Page(port, c.b)]
    await page.load('/api/containers')
    for (const url of urls) await page.load(url)
    page.connect()
    const plain = (p: Page, url: string) => { const { asOf: _asOf, day: _day, checkedAt: _checkedAt, ...rest } = p.answers.get(url) as Read & { day?: unknown; checkedAt?: unknown }; return JSON.parse(JSON.stringify(rest)) as unknown }
    const step = async (what: string, changes: string[], change: () => unknown, isOver = () => true) => {
      const before = new Map(urls.map(url => [url, plain(page, url)]))
      await change()
      await until(what, isOver)
      await page.reaches(c.store.lastEventId())
      for (const url of urls) {
        await fresh.load(url)
        expect(plain(page, url), `${what}: ${url}`).toEqual(plain(fresh, url))
      }
      for (const url of changes) expect(plain(page, url), `${what} changes ${url}`).not.toEqual(before.get(url))
    }
    await step('an install', ['/api/plugins', `/api/agents/${c.manager}`], () => c.install({ tools: ['echo'] }, []))
    await step('access', ['/api/plugins', '/api/agents', `/api/agents/${c.manager}`], () => c.post('/api/plugins/tools/access', { agentId: c.manager, allowed: true }))
    const events = (type: string) => c.store.all('select 1 from event where type=?', type).length
    await step('the download', ['/api/containers', '/api/plugins'], () => c.post('/api/containers/image'), () => events('containers.progress') >= 2)
    await step('a try', [], () => c.post('/api/plugins/tools/try'))
    fake.set({ refuses: 125 })
    await step('a failure in a run', ['/api/plugins'], async () => {
      // A new version, so that its list is not known yet.
      await c.install({ tools: ['echo'], version: '2.0.0' }, [])
      const tools = c.engine.programs.forRun({ claim: {} as never, callId: () => '' }, c.manager)
      await tools.prepare(undefined)
      await tools.close()
    }, () => events('plugin.trouble') === 1)
    page.stop()
  })

  it('does the same for plugins, the catalogue and what the page of a plugin has read', async () => {
    const port = await freePort()
    const time = { at: Date.parse('2027-01-10T12:00:00Z') }
    const s = shelf()
    const c = await openCompany({ origin: `http://127.0.0.1:${port}`, now: () => time.at, saveKeys: false, catalogue: s.dir, engine: { modelFor: () => fixed(standIn()) } })
    open.add(c)
    await c.app.listen({ host: '127.0.0.1', port })
    const { store, engine } = c
    const b = await c.owner()
    const DATA = '/api/plugins/sample/data'
    const urls = ['/api/plugins', '/api/catalogue', '/api/skills', '/api/agents', `/api/agents/${c.researcher}`, DATA]
    s.put({ part: { data: ['briefs.read', 'schedules.read'] } })
    const page = new Page(port, b)
    const fresh = new Page(port, b)
    for (const url of urls) await page.load(url)
    page.connect()
    const plain = (p: Page, url: string) => { const { asOf: _asOf, day: _day, ...rest } = p.answers.get(url) as Read & { day?: unknown }; return JSON.parse(JSON.stringify(rest)) as unknown }
    /** `changes`: the addresses whose answers this must change, so that a step that changes nothing proves nothing. */
    const step = async (what: string, changes: string[], change: () => unknown) => {
      const before = new Map(urls.map(url => [url, plain(page, url)]))
      // Long enough for the limit of calls to start anew.
      time.at += 11_000
      await change()
      await until('nothing works', () => !store.get(`select 1 from run where state in ('queued','working')`))
      await page.reaches(store.lastEventId())
      for (const url of urls) {
        await fresh.load(url)
        expect(plain(page, url), `${what}: ${url}`).toEqual(plain(fresh, url))
      }
      for (const url of changes) expect(plain(page, url), `${what} changes ${url}`).not.toEqual(before.get(url))
    }
    const write = (fn: () => unknown) => () => { store.write(fn) }
    const post = async (url: string, body: object) => { const res = await b.post(url, { requestId: `request-${store.lastEventId()}`, ...body }); expect(res.statusCode, res.body).toBe(200) }
    const install = async () => post('/api/plugins/sample/install', yesTo(((await b.get('/api/catalogue')).json() as CatalogueAnswer).plugins[0]!))
    const skill = () => store.get<{ id: string; version: number }>(`select id, version from skill where removed_at is null`)!

    await step('an install', ['/api/plugins', '/api/catalogue', '/api/skills', `/api/agents/${c.researcher}`, DATA], install)
    const projectId = engine.createProject('News')
    let schedule = ''
    const plan = { agentId: c.researcher, title: 'Daily', instructions: 'SCRIPT write:a.md hand_in', time: '12:30', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } }
    await step('a schedule of an agent without the skill', [], write(() => { schedule = addSchedule(store, projectId, plan) }))
    await step('the skill is given', ['/api/skills', DATA], write(() => setUse(store, skill().id, c.researcher, { on: true, use: 'fits', values: {} })))
    await step('switched on', [DATA], write(() => switchSchedule(store, schedule, true)))
    await step('another title', [DATA], write(() => changeSchedule(store, schedule, 1, { ...plan, title: 'Other' })))
    engine.start()
    await step('it runs', [DATA], () => { time.at = Date.parse('2027-01-10T12:30:00Z'); engine.check() })
    await step('the brief of its task', [DATA], write(() => {
      const { task_id, version } = store.get<{ task_id: string; version: string }>('select r.task_id, v.id version from schedule_run r join file_version v on v.task_id=r.task_id')!
      store.run(`insert into brief(id,task_id,file_version_id,day,title,intro,created_at) values('brief-1',?,?,'2027-01-10','T','',?)`, task_id, version, time.at)
      store.event('brief.saved', { taskId: task_id }, { brief: 'brief-1', stories: 0 })
    }))
    await step('a mark', [DATA], () => post('/api/briefs/brief-1/mark', { mark: 'useful' }))
    const draft = { name: 'my-name', description: 'Mine.', body: 'Mine.', files: [], settings: [], broken: null }
    await step('the owner changes the skill', ['/api/plugins', '/api/catalogue', '/api/skills'], () => post(`/api/skills/${skill().id}`, { basedOn: 1, draft }))
    s.put({ version: '2.0.0', part: { data: ['schedules.read'] }, skills: { 'sample-skill': 'New.' } })
    await step('an update', ['/api/plugins', '/api/catalogue', '/api/skills', DATA], install)
    await step('the skill is removed', ['/api/plugins', '/api/catalogue', '/api/skills', DATA], write(() => removeSkill(store, skill().id)))
    await step('a remove', ['/api/plugins', '/api/catalogue', DATA], () => post('/api/plugins/sample/remove', { withSkills: true }))

    // The same for a plugin from a file.
    const upload = (version: string) => async () => {
      const res = await b.send({ method: 'POST', url: `/api/packages?requestId=request-${store.lastEventId()}&fileName=a.zip`, payload: packed(pluginFiles({ id: 'brought', version })), headers: { 'content-type': 'application/zip' } })
      expect(res.statusCode, res.body).toBe(200)
    }
    const installFile = async () => post('/api/plugins/brought/install', yesTo(((await b.get('/api/catalogue')).json() as CatalogueAnswer).plugins.find(p => p.id === 'brought')!))
    await step('an upload', ['/api/catalogue'], upload('1.0.0'))
    await step('it is thrown away', ['/api/catalogue'], () => post('/api/packages/brought/discard', {}))
    await step('it comes again', ['/api/catalogue'], upload('1.0.0'))
    await page.load('/api/packages/brought/skills')
    urls.push('/api/packages/brought/skills')
    await step('the owner writes a skill with the same name', ['/api/catalogue', '/api/packages/brought/skills'], () => post('/api/skills', { draft: { ...draft, name: 'brought-skill' } }))
    await step('he removes it', ['/api/catalogue', '/api/packages/brought/skills'], write(() => removeSkill(store, skill().id)))
    // After the install there is nothing at this address.
    page.answers.delete(urls.pop()!)
    await step('its install', ['/api/plugins', '/api/catalogue', '/api/skills'], installFile)
    await step('an update waits', ['/api/plugins', '/api/catalogue'], upload('1.0.1'))
    // In two parts, because a session without a visit ends after 7 days too.
    time.at += 4 * 86_400_000
    await page.load('/api/plugins')
    time.at += 3 * 86_400_000
    await step('it waited too long', ['/api/plugins', '/api/catalogue'], () => engine.check())
    await step('its remove', ['/api/plugins', '/api/skills'], () => post('/api/plugins/brought/remove', { withSkills: true }))
    page.stop()
    expect(page.cuts).toBeGreaterThan(4)
  })

  it('names the data of a plugin only for what its page may read, and not for each step of an agent', async () => {
    const s = shelf()
    for (const [id, data] of [['briefs', ['briefs.read']], ['clock', ['schedules.read']], ['marks', ['briefs.mark']]] as const) s.put({ id, part: { data } })
    const c = await openCompany({ saveKeys: false, catalogue: s.dir, engine: { modelFor: () => fixed(standIn()) } })
    open.add(c)
    const b = await c.owner()
    for (const p of ((await b.get('/api/catalogue')).json() as CatalogueAnswer).plugins) expect((await b.post(`/api/plugins/${p.id}/install`, { requestId: `request-${p.id}`, ...yesTo(p) })).statusCode).toBe(200)
    const told = new Map<string, Set<string>>()
    const out = { writeHead() {}, on() {}, end() {}, destroy() {}, writableLength: 0, write: (text: string) => {
      const data = /^event: change\ndata: (.*)$/m.exec(text)?.[1]
      if (!data) return
      const { type, changed } = JSON.parse(data) as LiveChange
      for (const url of changed) if (url.endsWith('/data')) told.set(url, (told.get(url) ?? new Set()).add(type))
    } }
    c.app.live.open((await b.get('/api/me')).json().sessionId as string, out as never, {}, undefined)
    const projectId = c.engine.createProject('p')
    c.engine.start()
    c.store.write(() => runNow(c.store, addSchedule(c.store, projectId, { agentId: c.researcher, title: 'x', instructions: 'SCRIPT write:a.md hand_in', time: '06:00', days: [1], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } })))
    await until('it is done', () => c.store.get(`select 1 from task where state='done'`) !== undefined)
    c.store.write(() => c.store.event('brief.saved', { projectId }, { brief: 'x', stories: 0 }))
    expect([...told].map(([url, types]) => [url, [...types].sort()]).sort()).toEqual([['/api/plugins/briefs/data', ['brief.saved']], ['/api/plugins/clock/data', ['schedule.added', 'schedule.run', 'task.state']]])
  })
})
