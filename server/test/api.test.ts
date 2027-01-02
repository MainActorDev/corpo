import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Me, ProjectAnswer, Step, ThreadAnswer } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { cutText, oneLine } from '../src/views/steps.ts'
import { fixed, NO_MODEL } from './support/models.ts'
import { PRICE, standIn, taskTitle } from './support/model.ts'
import { addAgent, seedChain, stateOf, until } from './support/setup.ts'
import { browser, openSite, ORIGIN, sameOrigin, signedIn, type Browser, type Site, type SiteOptions } from './support/web.ts'

const open = new Set<Site>()
afterEach(async () => {
  for (const s of open) await s.close()
  open.clear()
})
async function site(options?: SiteOptions): Promise<Site> {
  const s = await openSite(options)
  open.add(s)
  return s
}
const PUBLIC = ['GET /api/health', 'GET /api/me', 'POST /api/sign-in']
const apiRoutes = (s: Site) => s.app.routeList.map(r => r.split(' ') as ['GET' | 'POST', string]).filter(([, url]) => url.startsWith('/api'))
/** One route takes a .zip file and no JSON. Everything else about it is the same. */
const typeOf = (url: string): string => url === '/api/packages' ? 'application/zip' : 'application/json'
const filled = (url: string) => url.replace(/:\w+/g, 'x')
const thread = async (b: Browser, id: string) => (await b.get(`/api/threads/${id}`)).json() as ThreadAnswer
const lines = (steps: Step[]) => steps.map(s => [s.kind, s.tool, s.target, s.state])

describe('the guard', () => {
  it('lets nobody in without a session, except for three routes', async () => {
    const s = await site()
    const routes = apiRoutes(s)
    expect(routes.length).toBeGreaterThan(27)
    const answered: string[] = []
    for (const [method, url] of routes) {
      for (const cookie of ['', 'corpo=', `corpo=${'A'.repeat(43)}`]) {
        const res = await s.app.inject({ method, url: filled(url), headers: { ...sameOrigin(), cookie, ...(method === 'POST' ? { 'content-type': typeOf(url) } : {}) }, ...(method === 'POST' ? { payload: '{}' } : {}) })
        if (PUBLIC.includes(`${method} ${url}`)) answered.push(`${method} ${url}`)
        else expect([method, url, res.statusCode, res.json().error]).toEqual([method, url, 401, 'not_signed_in'])
        expect(res.statusCode === 401).toBe(!PUBLIC.includes(`${method} ${url}`))
      }
    }
    expect([...new Set(answered)].sort()).toEqual(PUBLIC)
  })

  it('protects a new route without being told to', async () => {
    const s = await site()
    s.app.get('/api/brand-new', async () => ({ secret: true }))
    expect((await browser(s.app).get('/api/brand-new')).statusCode).toBe(401)
    expect((await browser(s.app).get('/%61pi/brand-new')).statusCode).toBe(401)
    expect((await (await signedIn(s)).get('/api/brand-new')).json()).toEqual({ secret: true })
  })

  it('refuses every change that comes from elsewhere or is not JSON', async () => {
    const s = await site()
    const b = await signedIn(s)
    const changes = apiRoutes(s).filter(([method]) => method !== 'GET')
    expect(changes.length).toBeGreaterThan(13)
    const host = new URL(ORIGIN).host
    const send = (url: string, headers: Record<string, string>, payload = '{}') =>
      s.app.inject({ method: 'POST', url: filled(url), payload, headers: { host, cookie: b.cookie, 'content-type': typeOf(url), ...headers } })
    for (const [, url] of changes) {
      for (const headers of [{ 'sec-fetch-site': 'cross-site', origin: ORIGIN }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'none' }, { origin: 'https://evil.example' }, { origin: 'null' }, {}]) {
        const res = await send(url, headers as Record<string, string>)
        expect([url, res.statusCode, res.json().error]).toEqual([url, 403, 'cross_origin'])
      }
      for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain; application/json', typeOf(url) === 'application/json' ? 'application/zip' : 'application/json', '']) {
        const res = await send(url, { origin: ORIGIN, 'content-type': type })
        expect([url, type, res.statusCode, res.json().error]).toEqual([url, type, 415, url === '/api/packages' ? 'not_zip' : 'not_json'])
      }
    }
    // None of it did anything, and the session is still there. An older browser without Sec-Fetch-Site may write.
    expect((await b.get('/api/sessions')).json().sessions).toHaveLength(1)
    expect((await send('/api/sign-out', { origin: ORIGIN })).statusCode).toBe(200)
  })

  it('answers only under its own name, except for the health check', async () => {
    const s = await site()
    const b = await signedIn(s)
    for (const host of ['evil.example', '127.0.0.1', 'localhost:4180', '127.0.0.1:4181']) {
      const res = await s.app.inject({ url: '/api/projects', headers: { host, cookie: b.cookie } })
      expect([res.statusCode, res.json().error]).toEqual([421, 'wrong_host'])
      expect((await s.app.inject({ url: '/', headers: { host } })).statusCode).toBe(421)
      expect((await s.app.inject({ url: '/api/health', headers: { host } })).json()).toEqual({ ok: true })
    }
  })

  it('refuses large bodies and broken JSON in plain words', async () => {
    const s = await site()
    const b = await signedIn(s)
    const url = `/api/projects/${s.engine.createProject('p')}/posts`
    expect((await b.post(url, { requestId: 'request-1', text: 'x'.repeat(257 * 1024) })).json()).toMatchObject({ error: 'too_large' })
    expect((await b.send({ method: 'POST', url, payload: '{', headers: { 'content-type': 'application/json' } })).json()).toEqual({ error: 'bad_input', message: 'The request cannot be read.' })
    for (const body of [{}, { requestId: 'short', text: 'x' }, { requestId: 'request-1', text: '  ' }, { requestId: 'request-1', text: 5 }]) {
      const res = await b.post(url, body)
      expect([res.statusCode, res.json().error]).toEqual([400, 'bad_input'])
      expect(res.json().message).toMatch(/requestId|text/)
    }
    expect((await b.get(url)).json().posts).toEqual([])
  })
})

describe('reading', () => {
  it('answers 404 for ids that do not exist', async () => {
    const b = await signedIn(await site())
    for (const url of ['/api/projects/x', '/api/projects/x/posts', '/api/threads/x', '/api/files/x', '/api/threads/%00', `/api/projects/${encodeURIComponent("' or 1=1 --")}`]) {
      const res = await b.get(url)
      expect([url, res.statusCode, res.json().error]).toEqual([url, 404, 'not_found'])
    }
    expect((await b.get(`/api/threads/${'x'.repeat(101)}`)).statusCode).toBeGreaterThanOrEqual(400)
  })

  it('shows a finished project in every view', async () => {
    // The first agent looks for a file that is not there, reads the error and goes on.
    const missing = { message: { role: 'assistant' as const, content: null, tool_calls: [{ id: 'none', type: 'function' as const, function: { name: 'read_file', arguments: '{"path":"docs/none.md"}' } }] } }
    const s = await site({ engine: { modelFor: () => fixed(standIn(m => m.length === 2 && taskTitle(m) === 'compare' ? missing : undefined)) } })
    const b = await signedIn(s)
    const t = seedChain(s.engine, 'write:docs/comparison.md hand_in', 'read:docs/comparison.md ask write:docs/brief.md hand_in')
    s.engine.start()
    await until('the question is asked', () => s.engine.openQuestions().length === 1)

    const { questions } = (await b.get('/api/questions')).json()
    expect(questions).toMatchObject([{ kind: 'agent', text: 'Which colour?', choices: [{ id: 'Red', label: 'Red' }, { id: 'Blue', label: 'Blue' }], projectName: 'Landing page', threadTitle: 'brief', threadId: t.brief.threadId, agent: { name: 'Writer' } }])
    const { projects } = (await b.get('/api/projects')).json()
    expect(projects).toMatchObject([{ name: 'Landing page', openQuestions: 1, tasks: { waiting: 0, queued: 0, working: 0, needs_you: 1, stopped: 0, done: 1 } }])
    expect((await thread(b, t.brief.threadId)).question).toEqual(questions[0])

    expect((await b.post(`/api/questions/${questions[0].id}/answer`, { requestId: 'request-1', answer: 'Blue' })).statusCode).toBe(200)
    await until('the brief is done', () => stateOf(s.engine, t.brief.taskId) === 'done')

    const project = (await b.get(`/api/projects/${projects[0].id}`)).json() as ProjectAnswer
    expect(project.project).toMatchObject({ name: 'Landing page', chatThreadId: projects[0].chatThreadId })
    expect(project.threads.map(x => [x.title, x.task?.state, x.currentStep])).toEqual([['compare', 'done', null], ['brief', 'done', null]])
    expect(project.threads[1]!.task).toMatchObject({
      agent: { name: 'Writer', model: 'stand-in' }, waitsFor: [{ title: 'compare', state: 'done', arrived: true, threadId: t.compare.threadId }],
      used: { tokens: 60, costMicros: 80 }, limit: { ms: 30 * 60_000, tokens: 1_000_000, costMicros: 1_000_000 }, runningSince: null,
    })

    const compare = await thread(b, t.compare.threadId)
    expect(lines(compare.steps)).toEqual([
      ['model', null, null, 'ok'], ['tool', 'read_file', 'docs/none.md', 'failed'],
      ['model', null, null, 'ok'], ['tool', 'write_file', 'docs/comparison.md version 1', 'ok'],
      ['model', null, null, 'ok'], ['tool', 'hand_in', null, 'ok'],
      ['result', null, 'docs/comparison.md version 1', 'ok'],
    ])
    expect(compare.steps[0]!.usage).toEqual({ tokens: 15, tokensIn: 10, tokensCached: 0, tokensOut: 5, costMicros: 20, measured: 'all', reserved: false })
    expect(compare.steps[1]!.detail).toEqual({ arguments: '{"path":"docs/none.md"}', result: null, error: 'error: there is no such file in this project; list_files shows what there is', cut: false })
    expect(compare.steps[3]!.fileVersionId).toBe(compare.files[0]!.versionId)
    for (const step of compare.steps) expect(step.endedAt).toBeGreaterThanOrEqual(step.startedAt)
    expect(new Set(compare.steps.map(x => x.id)).size).toBe(compare.steps.length)

    const brief = await thread(b, t.brief.threadId)
    expect(brief.inputs).toMatchObject([{ path: 'docs/comparison.md', version: 1, versionId: compare.files[0]!.versionId, fromThreadId: t.compare.threadId }])
    expect(brief.files).toMatchObject([{ path: 'docs/brief.md', version: 1 }])
    expect(brief.task).toMatchObject({ instructions: expect.stringContaining('SCRIPT') })
    expect(brief.steps.map(x => x.kind)).toEqual(['model', 'tool', 'model', 'tool', 'question', 'owner', 'model', 'tool', 'model', 'tool', 'result'])
    expect(brief.steps[4]).toMatchObject({ target: 'Which colour?', detail: { arguments: 'Which colour?', result: 'Blue' } })
    expect(brief.steps[5]).toMatchObject({ target: 'Blue' })

    const file = await b.get(`/api/files/${brief.files[0]!.versionId}`)
    expect(file.body).toMatch(/^Text of docs\/brief.md/)
    expect(file.headers).toMatchObject({ 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'content-disposition': "attachment; filename*=UTF-8''brief.md", 'cache-control': 'no-store' })
    expect(file.headers['content-security-policy']).toContain('sandbox')
  })

  it('keeps files of two projects apart, also when they have the same name', async () => {
    const s = await site()
    const b = await signedIn(s)
    const agentId = addAgent(s.engine)
    const [one, two] = ['one', 'two'].map(name => s.engine.createTasks(s.engine.createProject(name), [{ key: 'a', agentId, title: name, instructions: `SCRIPT ${name === 'one' ? 'write:a.md ' : 'list '}write:a.md hand_in` }]).a!)
    s.engine.start()
    await until('both are done', () => stateOf(s.engine, one!.taskId) === 'done' && stateOf(s.engine, two!.taskId) === 'done')
    const [first, second] = [await thread(b, one!.threadId), await thread(b, two!.threadId)]
    expect(first.files.map(f => f.version)).toEqual([1, 2])
    expect(second.files.map(f => f.version)).toEqual([1])
    const ids = first.files.map(f => f.versionId)
    expect(ids).not.toContain(second.files[0]!.versionId)
    // Every file that a step points to belongs to its own thread.
    expect(first.steps.map(x => x.fileVersionId).filter(Boolean)).toEqual(ids)
    expect(second.steps.map(x => x.fileVersionId).filter(Boolean)).toEqual([second.files[0]!.versionId])
    expect((await b.get(`/api/files/${second.files[0]!.versionId}`)).body).toBe('Text of a.md, turn 1')
    // An id of another kind of thing is not a file.
    for (const id of [one!.threadId, one!.taskId]) expect((await b.get(`/api/files/${id}`)).statusCode).toBe(404)
  })

  it('says "running" only while this process works on it', async () => {
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const s = await site({ engine: { modelFor: () => fixed(standIn(() => held)) } })
    const b = await signedIn(s)
    const t = seedChain(s.engine)
    s.engine.start()
    await until('the model is called', () => s.engine.store.get(`select 1 from spend where state='open'`) !== undefined)
    const url = `/api/projects/${s.engine.store.get<{ id: string }>('select id from project')!.id}`
    const [working, waiting] = ((await b.get(url)).json() as ProjectAnswer).threads
    expect(working).toMatchObject({ task: { state: 'working', used: { costMicros: expect.any(Number) } }, currentStep: { kind: 'model', state: 'running', endedAt: null, usage: { reserved: true } } })
    expect(working!.task!.runningSince).toBeGreaterThan(0)
    expect(waiting).toMatchObject({ task: { state: 'waiting', waitsFor: [{ title: 'compare', state: 'working', arrived: false }], runningSince: null }, currentStep: null })

    // The same database after a crash: the record still says "working", but nobody works.
    const { store } = s.engine
    store.write(() => store.run(`update run set boot_id='gone' where state='working'`))
    const after = await thread(b, t.compare.threadId)
    expect(after.task!.runningSince).toBeNull()
    expect(after.steps.map(x => x.state)).toEqual(['failed'])
    go()
  })

  it('shows a cut tool call as failed, before and after the repair', async () => {
    const s = await site()
    const b = await signedIn(s)
    const t = seedChain(s.engine)
    const { store } = s.engine
    const runId = store.get<{ id: string }>('select id from run')!.id
    const call = { id: 'c1', type: 'function', function: { name: 'write_file', arguments: '{"path":"a.md","content":"x"}' } }
    const save = (seq: number, kind: string, body: object) =>
      store.run('insert into message(task_id,seq,run_id,kind,body,created_at) values(?,?,?,?,?,1)', t.compare.taskId, seq, runId, kind, JSON.stringify(body))
    store.write(() => {
      save(1, 'opening', { role: 'user', content: 'SCRIPT write:docs/comparison.md hand_in' })
      save(2, 'model', { role: 'assistant', content: null, tool_calls: [call] })
    })
    const [before] = (await thread(b, t.compare.threadId)).steps
    expect(before).toMatchObject({ tool: 'write_file', target: 'a.md', state: 'failed', endedAt: null, fileVersionId: null, detail: { result: null, error: expect.stringContaining('restarted') } })
    s.engine.start()
    await until('the task is done', () => stateOf(s.engine, t.compare.taskId) === 'done')
    const { steps } = await thread(b, t.compare.threadId)
    expect(steps[0]).toEqual(before)
    expect(steps[1]).toMatchObject({ kind: 'notice', target: expect.stringContaining('interrupted') })
  })

  it('cuts long details at 20 KB, between characters', () => {
    expect(cutText('a'.repeat(20_480))).toEqual({ text: 'a'.repeat(20_480), cut: false })
    const { text, cut } = cutText(`${'a'.repeat(20_479)}€uro`)
    expect([text.length, cut]).toEqual([20_479, true])
    expect(oneLine(`  one\n two ${'😀'.repeat(200)}`)).toBe(`one two ${'😀'.repeat(111)}…`)
  })

  it('takes a file that starts with "error:" for what it is, and flags a long one', async () => {
    const text = `error: this is the content of a file. ${'long '.repeat(6000)}`
    const s = await site({ engine: { modelFor: () => fixed(standIn(messages => messages.length === 2
      ? { message: { role: 'assistant', content: 'I write it.', tool_calls: [{ id: 'w', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'a.md', content: text }) } }, { id: 'r', type: 'function', function: { name: 'read_file', arguments: '{"path":"./a.md","version":1}' } }, { id: 'u', type: 'function', function: { name: 'no_such_tool', arguments: '{}' } }] } }
      : undefined)) } })
    const b = await signedIn(s)
    const t = s.engine.createTasks(s.engine.createProject('p'), [{ key: 'a', agentId: addAgent(s.engine), title: 'a', instructions: 'SCRIPT list hand_in' }]).a!
    s.engine.start()
    await until('the task is done', () => stateOf(s.engine, t.taskId) === 'done')
    const { steps, files } = await thread(b, t.threadId)
    expect(lines(steps).slice(0, 4)).toEqual([
      ['model', null, 'I write it.', 'ok'], ['tool', 'write_file', 'a.md version 1', 'ok'], ['tool', 'read_file', 'a.md version 1', 'ok'], ['tool', 'no_such_tool', null, 'failed'],
    ])
    expect(steps[2]).toMatchObject({ fileVersionId: files[0]!.versionId, detail: { cut: true, error: null } })
    expect(Buffer.byteLength(steps[2]!.detail.result!)).toBe(20 * 1024)
  })

  it('reads "asOf" in the same moment as the rest', async () => {
    const s = await site()
    const b = await signedIn(s)
    seedChain(s.engine)
    const second = new Store(openDatabase(join(s.dir, 'corpo.db')), Date.now)
    const { openQuestions } = s.engine
    const before = s.engine.store.lastEventId()
    // Something is saved after the list was read and before the answer is complete.
    s.engine.openQuestions = () => {
      const list = openQuestions()
      second.write(() => second.event('question.asked', {}))
      return list
    }
    expect((await b.get('/api/questions')).json()).toEqual({ questions: [], paused: [], asOf: String(before) })
    s.engine.openQuestions = openQuestions
    expect(s.engine.store.lastEventId()).toBe(before + 1)
    second.db.close()
  })

  it('has "asOf" in every answer', async () => {
    const s = await site()
    const b = await signedIn(s)
    const t = seedChain(s.engine)
    const projectId = s.engine.store.get<{ id: string }>('select id from project')!.id
    const agentId = s.engine.store.get<{ id: string }>('select id from agent')!.id
    for (const url of ['/api/me', '/api/sessions', '/api/projects', `/api/projects/${projectId}`, `/api/projects/${projectId}/posts`, `/api/threads/${t.brief.threadId}`, '/api/questions', '/api/home', '/api/keys', '/api/models', '/api/limits', '/api/spend', '/api/plugins', '/api/agents', `/api/agents/${agentId}`, `/api/agents/${agentId}/versions/1`]) {
      expect([url, (await b.get(url)).json().asOf]).toEqual([url, String(s.engine.store.lastEventId())])
    }
    const me = (await b.get('/api/me')).json() as Me
    expect(me.signedIn).toBe(true)
  })
})

describe('changing', () => {
  it('saves a post in the project chat and says that nobody reads it yet', async () => {
    const s = await site()
    const b = await signedIn(s)
    const url = `/api/projects/${s.engine.createProject('p')}/posts`
    const first = await b.post(url, { requestId: 'request-1', text: 'Hello' })
    expect(first.json()).toEqual({ postId: expect.any(String), delivered: false, delivery: 'none', asOf: expect.any(String) })
    expect((await b.post(url, { requestId: 'request-1', text: 'Hello' })).json()).toEqual(first.json())
    const page = (await b.get(url)).json()
    expect(page.posts).toMatchObject([{ id: first.json().postId, author: 'owner', agent: null, text: 'Hello', delivery: 'none' }])
    // The chat is a thread like the others, and it is not in the list of threads.
    expect(await thread(b, page.threadId)).toMatchObject({ thread: { isProjectChat: true }, task: null, steps: [], posts: page.posts })
    expect((await b.get(url.replace('/posts', ''))).json().threads).toEqual([])
  })

  it('does a repeated request once, also at the same moment, and refuses its id for something else', async () => {
    const s = await site()
    const b = await signedIn(s)
    const url = `/api/projects/${s.engine.createProject('p')}/posts`
    const all = await Promise.all(Array.from({ length: 5 }, () => b.post(url, { requestId: 'request-1', text: 'Hello' })))
    expect(new Set(all.map(r => r.body)).size).toBe(1)
    const other = await b.post(url, { requestId: 'request-1', text: 'Something else' })
    expect([other.statusCode, other.json().error]).toEqual([409, 'request_id_used'])
    expect((await b.get(url)).json().posts).toHaveLength(1)
    expect(s.engine.eventsSince(0).filter(e => e.type === 'post.created')).toHaveLength(1)
  })

  it("delivers a message in an agent's thread, and only saves it when the task is over", async () => {
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const s = await site({ engine: { modelFor: () => fixed(standIn(() => held)) } })
    const b = await signedIn(s)
    const { compare } = seedChain(s.engine)
    s.engine.start()
    const url = `/api/threads/${compare.threadId}/posts`
    expect((await b.post(url, { requestId: 'request-1', text: 'Shorter,\nplease' })).json()).toMatchObject({ delivered: false, delivery: 'waiting' })
    expect((await thread(b, compare.threadId)).posts).toMatchObject([{ delivery: 'waiting' }])
    go()
    await until('the task is done', () => stateOf(s.engine, compare.taskId) === 'done')
    expect((await b.post(url, { requestId: 'request-2', text: 'Thanks' })).json()).toMatchObject({ delivery: 'none' })
    const page = await thread(b, compare.threadId)
    expect(page.posts.map(p => p.delivery)).toEqual(['delivered', 'none'])
    expect(page.steps.filter(x => x.kind === 'owner')).toMatchObject([{ target: 'Shorter, please', detail: { result: 'Shorter,\nplease' } }])
  })

  it('takes one answer to a question', async () => {
    const s = await site()
    const b = await signedIn(s)
    const { compare } = seedChain(s.engine, 'ask write:a.md hand_in')
    s.engine.start()
    await until('the question is asked', () => s.engine.openQuestions().length === 1)
    const url = `/api/questions/${s.engine.openQuestions()[0]!.id}/answer`
    const first = await b.post(url, { requestId: 'request-1', answer: 'Blue' })
    expect(first.json()).toEqual({ answered: true, asOf: expect.any(String) })
    // The same click again gets the first answer. Another click comes too late.
    expect((await b.post(url, { requestId: 'request-1', answer: 'Blue' })).json()).toEqual(first.json())
    for (const requestId of ['request-2', 'request-2']) {
      const late = await b.post(url, { requestId, answer: 'Red' })
      expect([late.statusCode, late.json().error]).toEqual([409, 'already_answered'])
    }
    await until('the task is done', () => stateOf(s.engine, compare.taskId) === 'done')
    expect(s.engine.store.all('select answer from question')).toEqual([{ answer: 'Blue' }])
  })

  it('takes only a given choice when the engine asks, and says when no model is set up', async () => {
    const s = await site({ engine: { modelFor: () => NO_MODEL } })
    const b = await signedIn(s)
    const { compare } = seedChain(s.engine)
    s.engine.start()
    await until('the question is asked', () => s.engine.openQuestions().length === 1)
    const [q] = (await b.get('/api/questions')).json().questions
    expect(q).toMatchObject({ kind: 'engine', reason: 'no_model', text: expect.stringContaining('No AI model is set up') })
    expect(s.engine.store.get('select 1 from spend')).toBeUndefined()
    const url = `/api/questions/${q.id}/answer`
    expect((await b.post(url, { requestId: 'request-1', answer: 'maybe' })).json()).toEqual({ error: 'bad_input', message: 'This is not one of the choices.' })
    expect((await b.post(url, { requestId: 'request-1', answer: 'stop' })).statusCode).toBe(200)
    const page = await thread(b, compare.threadId)
    expect(page.task!.state).toBe('stopped')
    expect(page.steps.map(x => [x.kind, x.target])).toEqual([['question', expect.stringContaining('No AI model')], ['notice', 'You stopped this task.']])
    expect(page.steps[0]!.detail.result).toBe('Stop')
  })

  it('stops a task once', async () => {
    const s = await site()
    const b = await signedIn(s)
    const { compare, brief } = seedChain(s.engine)
    const url = `/api/tasks/${compare.taskId}/stop`
    const first = await b.post(url, { requestId: 'request-1' })
    expect(first.json()).toMatchObject({ stopped: true, state: 'stopped' })
    expect((await b.post(url, { requestId: 'request-1' })).json()).toEqual(first.json())
    expect((await b.post(url, { requestId: 'request-2' })).json()).toMatchObject({ stopped: false, state: 'stopped' })
    expect((await thread(b, brief.threadId)).steps).toMatchObject([{ kind: 'notice', target: expect.stringContaining('was stopped') }])
  })

  it('answers 404 for a change to something that does not exist, and remembers nothing', async () => {
    const s = await site()
    const b = await signedIn(s)
    for (const [url, body] of [['/api/projects/x/posts', { text: 'x' }], ['/api/threads/x/posts', { text: 'x' }], ['/api/questions/x/answer', { answer: 'x' }], ['/api/tasks/x/stop', {}]] as const) {
      const res = await b.post(url, { requestId: 'request-1', ...body })
      expect([url, res.statusCode, res.json().error]).toEqual([url, 404, 'not_found'])
    }
    expect(s.engine.store.get('select 1 from request')).toBeUndefined()
  })
})
