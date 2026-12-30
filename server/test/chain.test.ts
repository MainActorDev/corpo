// The whole company with stand-ins for every service: from one message in the chat to a page that the owner picked.
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import type { DecisionAnswer, LiveChange, PostsAnswer, ProjectAnswer, QuestionsAnswer, RequestsAnswer, ThreadAnswer } from '../src/api-types.ts'
import { folderCamera } from '../src/camera.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { fakeCamera } from './support/camera.ts'
import { openCompany, type CompanyOptions } from './support/company.ts'
import { call, closeFakes, fakeTavily, fakeWeb, fakeZai, finish, page, plays, roleOf, step, turns, work } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { anthropicAt, CLAUDE } from './support/models.ts'
import { peek, tempDir, until } from './support/setup.ts'
import { ORIGIN, sameOrigin } from './support/web.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const html = (text: string) => `<!doctype html><html lang="en"><body><h1>${text}</h1></body></html>`
const save = (direction: string) => call('save_direction', { direction, name: `Idea ${direction}`, line: 'x', html: html(direction) })

it.each(['openai', 'anthropic'] as const)('goes from a message over facts, a brief and two pages to work that gets only the picked page (%s)', async format => {
  const script = plays({
    coordinator: turns([step(work('Researcher', 'Facts'))], [call('read_file', { path: 'docs/facts.md' }), step(work('Product Manager', 'Brief', ['docs/facts.md 1']))],
      [step(work('Designer', 'Pages', ['docs/brief.md 1']))], [step(work('Researcher', 'Check', ['design/direction-b.html 1']))], [finish('The page is checked.')]),
    researcher: [
      r => r.messages[1]!.content!.includes('Your task: Check') ? call('read_file', { path: 'design/direction-b.html' }) : call('web_search', { query: 'pages' }),
      r => r.messages[1]!.content!.includes('Your task: Check') ? call('write_file', { path: 'docs/check.md', content: r.messages.at(-1)!.content! }) : call('write_file', { path: 'docs/facts.md', content: 'Facts.' }),
      call('hand_in'),
    ],
    manager: [call('read_file', { path: 'docs/facts.md' }), call('write_file', { path: 'docs/brief.md', content: 'Brief.' }), call('hand_in')],
    designer: [call('read_file', { path: 'docs/brief.md' }), save('A'), save('B'), call('look_at_pages'), call('show_directions', { question: 'Which one?' })],
  })
  const service = format === 'openai' ? await fakeZai(r => { checkHistory(r.messages); return script(r) }) : await fakeAnthropic(r => { checkHistory(r.messages); return script(r) })
  const options: Partial<CompanyOptions> = format === 'openai' ? { zai: service } : { brain: { provider: anthropicAt(service.baseUrl), key: 'planted-claude-key', model: CLAUDE } }
  const dir = tempDir()
  const camera = fakeCamera(dir)
  open.add(camera)
  const c = await openCompany({ ...options, dir, engine: { camera: folderCamera(join(dir, 'camera')) }, tavily: await fakeTavily(() => [{ title: 'T', url: 'https://a.example/', content: 'x' }]), web: await fakeWeb({ 'a.example': page('x') }) })
  open.add(c)
  const b = await c.owner()
  const get = async <T>(url: string) => (await b.get(url)).json() as T
  const projectId = c.engine.createProject('Landing page', 'More users')

  // What the owner's browser hears.
  await c.app.listen({ host: '127.0.0.1', port: 0 })
  const heard: LiveChange[] = []
  // fetch would write a host of its own.
  let rest = ''
  const stream = request({ port: (c.app.server.address() as AddressInfo).port, path: '/api/live', headers: { ...sameOrigin(ORIGIN), cookie: b.cookie } }, res => res.setEncoding('utf8').on('data', part => {
    const events = (rest + String(part)).split('\n\n')
    rest = events.pop()!
    for (const e of events) if (e.includes('event: change')) heard.push(JSON.parse(e.split('data: ')[1]!) as LiveChange)
  }).on('error', () => {})).on('error', () => {})
  stream.end()
  await until('the stream is open', () => c.app.live.size === 1)

  c.engine.start()
  await b.post(`/api/projects/${projectId}/posts`, { requestId: 'request-post', text: 'Make a page' })
  await until('it asks to pick', () => c.engine.openQuestions().length === 1)
  const { questions: [q] } = await get<QuestionsAnswer>('/api/questions')
  // The search made the facts, the brief and the pages "from the web".
  expect(q!.decision!.directions.map(d => [d.letter, d.untrusted, d.pictures.length])).toEqual([['A', true, 2], ['B', true, 2]])
  expect((await get<DecisionAnswer>(`/api/decisions/${q!.id}`)).next).toEqual([])
  await b.post(`/api/decisions/${q!.id}/answer`, { requestId: 'request-pick', pick: 'B' })
  await until('all is done', () => c.store.get(`select 1 from task where state<>'done'`) === undefined)
  expect((await get<DecisionAnswer>(`/api/decisions/${q!.id}`)).next.map(n => [n.title, n.agent.name, n.state, n.received])).toEqual([['Check', 'Researcher', 'done', true]])
  expect((await get<RequestsAnswer>(`/api/projects/${projectId}/requests`)).requests).toMatchObject([{ state: 'finished', decisions: [1, 2, 3, 4].map(nr => ({ nr, kind: 'step' })).concat({ nr: 5, kind: 'finish' } as never) }])

  const { threads } = await get<ProjectAnswer>(`/api/projects/${projectId}`)
  const check = await get<ThreadAnswer>(`/api/threads/${threads.find(t => t.title === 'Check')!.id}`)
  expect(check.inputs.map(i => i.path)).toEqual(['design/direction-b.html'])
  expect((await b.get(`/api/files/${check.files[0]!.versionId}`)).body).toContain(html('B'))
  expect((await get<PostsAnswer>(`/api/projects/${projectId}/posts`)).posts.map(p => [p.agent?.name, p.text.slice(0, 20)])).toEqual([
    [undefined, 'Make a page'], ['Coordinator', 'This is next.\nNext: '], ['Researcher', 'Finished "Facts": do'], ['Coordinator', 'This is next.\nNext: '], ['Product Manager', 'Finished "Brief": do'],
    ['Coordinator', 'This is next.\nNext: '], ['Designer', 'You picked direction'], ['Coordinator', 'This is next.\nNext: '], ['Researcher', 'Finished "Check": do'], ['Coordinator', 'The page is checked.'],
  ])
  expect(new Set(service.requests.map(roleOf))).toEqual(new Set(['coordinator', 'researcher', 'manager', 'designer']))
  if ('wrong' in service) expect(service.wrong).toEqual([])
  const db = peek(dir)
  expect(db.one(`select count(*) from event where type like 'check.%'`)).toBe(0)
  db.close()

  await until('the browser heard of the pick', () => heard.some(e => e.type === 'decision.answered'))
  expect(heard.find(e => e.type === 'decision.answered')!.changed).toEqual(expect.arrayContaining(['/api/questions', `/api/decisions/${q!.id}`, `/api/projects/${projectId}/files`]))
})
