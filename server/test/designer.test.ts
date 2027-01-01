// The Designer: two directions, pictures of them, and the owner's pick. Also with a camera that does not work, a model that
// cannot see, and a server that is killed at the worst moments.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspect } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { DecisionAnswer, FilesAnswer, ModelsAnswer, PostsAnswer, QuestionsAnswer, ThreadAnswer } from '../src/api-types.ts'
import { folderCamera } from '../src/camera.ts'
import { fieldsOf, mustAgent, saveAgent } from '../src/engine/agents.ts'
import { inputBound, PICTURE_TOKENS } from '../src/engine/limits.ts'
import { shortLine } from '../src/engine/designer.ts'
import { ModelRefusal, shownWords } from '../src/models/refusal.ts'
import type { AnthropicBody } from './support/anthropic.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { fakeCamera, shot, type FakeCamera, type Work } from './support/camera.ts'
import { openCompany, type Company, type CompanyOptions } from './support/company.ts'
import type { CompanyPlan } from './support/company-worker.ts'
import { call, closeFakes, fakeZai, hasParts, plays, roleOf, type ModelRequest, type Reply, type Script } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { anthropicAt, CLAUDE, GLM } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { peek, stateOf, tempDir, until } from './support/setup.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const html = (text: string) => `<!doctype html><html lang="en"><head><title>${text}</title><style>body{color:#111}</style></head><body><main><h1>${text}</h1></main></body></html>`
const save = (direction: 'A' | 'B', n = 1) => call('save_direction', { direction, name: `Idea ${direction}${n}`, line: `What ${direction} is.`, html: html(`${direction}${n}`) })
const LOOK = call('look_at_pages')
const SHOW = call('show_directions', { question: 'Which one?' })
const ROUND = (n = 1) => [save('A', n), save('B', n), LOOK, SHOW]
const later = [call('read_file', { path: 'design/direction-b.html' }), call('write_file', { path: 'docs/plan.md', content: 'Plan.' }), call('hand_in')]

const FORMATS = ['openai', 'anthropic'] as const
type Format = typeof FORMATS[number]
async function brain(format: Format, script: Script) {
  const answer: Script = (r, n) => { checkHistory(r.messages); return script(r, n) }
  const service = format === 'openai' ? await fakeZai(answer) : await fakeAnthropic(answer)
  const options: Pick<CompanyOptions, 'zai' | 'brain'> = format === 'openai' ? { zai: service } : { brain: { provider: anthropicAt(service.baseUrl), key: 'planted-claude-key', model: CLAUDE } }
  return { service, options }
}

/** The whole server with a Designer that has its brief, and a camera in the same folder. */
async function studio(script: Script, { format = 'openai', work, camera: on = true, silentMs = 60_000 }: { format?: Format; work?: Work; camera?: boolean; silentMs?: number } = {}) {
  const dir = tempDir()
  const { service, options } = await brain(format, script)
  const camera = fakeCamera(dir, work)
  camera.state.on = on
  open.add(camera)
  const c = await openCompany({ ...options, dir, engine: { camera: folderCamera(join(dir, 'camera'), { silentMs }) } })
  open.add(c)
  const b = await c.owner()
  const design = c.give(c.designer, 'Design the page', 'Draw it.')
  let n = 0
  const get = async <T>(url: string) => (await b.get(url)).json() as T
  const question = async () => (await get<QuestionsAnswer>('/api/questions')).questions[0]
  return {
    ...c, b, service, camera, design, get, question,
    asked: async () => { await until('a question', () => c.engine.openQuestions().length === 1); return (await question())! },
    decision: async (id?: string) => get<DecisionAnswer>(`/api/decisions/${id ?? c.store.get<{ id: string }>('select question_id id from decision order by round desc')!.id}`),
    decide: (id: string, pick: string, feedback?: string, requestId = `request-${n++}`) => b.post(`/api/decisions/${id}/answer`, { requestId, pick, ...(feedback === undefined ? {} : { feedback }) }),
    undo: (id: string) => b.post(`/api/decisions/${id}/undo`, { requestId: `request-${n++}` }),
    files: () => c.store.all<{ path: string; version: number }>('select f.path, v.version from file_version v join file f on f.id=v.file_id order by v.rowid').map(f => `${f.path} ${f.version}`),
    thread: () => get<ThreadAnswer>(`/api/threads/${design.threadId}`),
    /** A task that waits for the design. */
    next: (title = 'Build it', agent = c.manager) => c.engine.createTasks(design.projectId, [{ key: 'n', agentId: agent, title, instructions: 'Do it.', needs: [design.taskId] }]).n!,
    quiet: () => until('nothing works', () => !c.store.get(`select 1 from run where state in ('queued','working') union all select 1 from look where state='open'`)),
  }
}
type Studio = Awaited<ReturnType<typeof studio>>
const designer = (steps: (Reply | ((r: ModelRequest) => Reply))[]) => plays({ designer: steps, manager: later })
const toolSays = (r: ModelRequest) => r.messages.findLast(m => m.role === 'tool')!.content!

describe('a design', () => {
  it('goes from two pages over pictures to a pick, and hands on only the picked page', async () => {
    const s = await studio(designer(ROUND()))
    const next = s.next()
    s.engine.start()
    const q = await s.asked()
    expect(q).toMatchObject({ kind: 'decision', reason: 'decision', text: 'Which one?', agent: { name: 'Designer' }, choices: [{ id: 'A', label: 'A, Idea A1' }, { id: 'B', label: 'B, Idea B1' }] })
    expect(q.decision).toMatchObject({
      id: q.id, round: 1, looked: true, answer: null, canUndo: false,
      directions: [{ letter: 'A', name: 'Idea A1', line: 'What A is.', path: 'design/direction-a.html', version: 1, lines: 1, size: html('A1').length, untrusted: false }, { letter: 'B', path: 'design/direction-b.html' }],
    })
    expect(q.decision!.directions.map(d => d.pictures.map(p => [p.letter, p.view, p.width, p.height]))).toEqual([[['A', 'laptop', 1254, 1568], ['A', 'phone', 255, 1568]], [['B', 'laptop', 1254, 1568], ['B', 'phone', 255, 1568]]])
    expect(s.camera.jobs.map(j => j.html)).toEqual([html('A1'), html('B1')])
    expect(await s.decision()).toMatchObject({ open: true, text: 'Which one?', next: [{ title: 'Build it', received: false }], earlier: [], undone: [], task: { state: 'needs_you' } })

    const { steps } = await s.thread()
    expect(steps.filter(x => x.title).map(x => [x.title, x.target, x.state, x.pictures.length])).toEqual([
      ['Saved direction A', 'design/direction-a.html version 1', 'ok', 0], ['Saved direction B', 'design/direction-b.html version 1', 'ok', 0], ['Looked at the pages', null, 'ok', 4], ['Asked you to pick', 'Which one?', 'ok', 0],
    ])
    const picture = steps.find(x => x.pictures.length)!.pictures[0]!
    const png = await s.b.get(`/api/pictures/${picture.id}`)
    expect([png.statusCode, png.headers['content-type'], png.headers['x-content-type-options'], png.rawPayload.equals(shot('laptop', 'a'))]).toEqual([200, 'image/png', 'nosniff', true])
    expect((await s.app.inject({ url: `/api/pictures/${picture.id}`, headers: { host: '127.0.0.1:4180' } })).statusCode).toBe(401)
    expect((await s.b.get(`/api/pictures/${q.decision!.directions[0].versionId}`)).statusCode).toBe(404)

    expect((await s.decide(q.id, 'B')).json()).toMatchObject({ answered: true })
    await until('the next one is done', () => stateOf(s.engine, next.taskId) === 'done')
    const got = await s.get<ThreadAnswer>(`/api/threads/${next.threadId}`)
    expect(got.inputs.map(i => [i.path, i.version])).toEqual([['design/direction-b.html', 1]])
    const seen = s.service.requests.find(r => roleOf(r) === 'manager')!
    expect(seen.messages[1]!.content).toContain('- "design/direction-b.html" version 1 (the page direction that the owner picked)')
    expect(seen.messages[1]!.content).not.toContain('direction-a')
    const { posts } = await s.get<PostsAnswer>(`/api/projects/${s.design.projectId}/posts`)
    expect(posts.map(p => p.text)).toEqual(['You picked direction B, "Idea B1", for "Design the page": design/direction-b.html version 1.', 'Finished "Build it": docs/plan.md version 1.'])
    expect(posts[0]!.finished!.files.map(f => f.path)).toEqual(['design/direction-b.html'])
    expect((await s.thread()).steps.at(-1)).toMatchObject({ kind: 'result', target: 'design/direction-b.html version 1' })
    const { files } = await s.get<FilesAnswer>(`/api/projects/${s.design.projectId}/files`)
    expect(files.map(f => [f.path, f.versions.map(v => [v.agent.name, v.direction?.pick ?? null, v.threadTitle])])).toEqual([
      ['design/direction-a.html', [['Designer', 'not picked', 'Design the page']]], ['design/direction-b.html', [['Designer', 'picked', 'Design the page']]], ['docs/plan.md', [['Product Manager', null, 'Build it']]],
    ])
    expect([readdirSync(s.camera.IN), readdirSync(s.camera.OUT).filter(n => !n.includes('alive'))]).toEqual([[], []])
    expect(s.store.all('select state, tries, blind from look')).toEqual([{ state: 'done', tries: 0, blind: 0 }])
  })

  it('shows who was picked in list_files, and to the coordinator', async () => {
    let listed = ''
    const s = await studio(plays({ designer: ROUND(), manager: [call('list_files'), r => { listed = toolSays(r); return later[1]! }, later[2]!], coordinator: [call('finish', { message: 'Yes.' })] }))
    s.engine.start()
    await s.decide((await s.asked()).id, 'A')
    const next = s.next()
    await until('done', () => stateOf(s.engine, next.taskId) === 'done')
    expect(JSON.parse(listed)).toEqual({
      given: [{ path: 'design/direction-a.html', version: 1, direction: 'the owner picked this one' }],
      project: [{ path: 'design/direction-a.html', version: 1, direction: 'the owner picked this one' }, { path: 'design/direction-b.html', version: 1, direction: 'the owner did not pick this one' }],
    })
    await s.b.post(`/api/projects/${s.design.projectId}/posts`, { requestId: 'request-chat', text: 'What now?' })
    await until('it was read', () => s.service.requests.some(r => roleOf(r) === 'coordinator'))
    const told = s.service.requests.find(r => roleOf(r) === 'coordinator')!.messages[1]!.content!
    expect(told).toContain('files: "design/direction-a.html" version 1 (picked by the owner)\n')
    expect(told).toContain('"Designer": Draws two different page directions from a brief, and you pick one.')
  })

  it('comes back twice after "neither", with new versions, more time and all rounds on record', async () => {
    const s = await studio(designer([...ROUND(1), SHOW, ...ROUND(2), ...ROUND(3)]))
    s.engine.start()
    const ids: string[] = []
    const limit = s.store.get<{ t: number; ms: number }>('select limit_tokens t, limit_ms ms from task where id=?', s.design.taskId)!
    for (const feedback of ['Too loud', 'Too much text']) {
      const { id } = await s.asked()
      ids.push(id)
      const refused = await s.decide(id, 'neither', '  ')
      expect([refused.statusCode, refused.json().message]).toEqual([400, 'Say what should be different, so that the Designer can draw two new directions.'])
      expect((await s.decide(id, 'neither', feedback)).statusCode).toBe(200)
      await until('it asks again', () => s.engine.openQuestions().some(q => q.id !== id))
    }
    const last = await s.decision()
    expect(last.decision).toMatchObject({ round: 3, looked: true, directions: [{ version: 3, name: 'Idea A3' }, { version: 3 }] })
    expect(last.earlier.map(d => [d.id, d.round, d.answer!.pick, d.answer!.feedback, d.directions.map(x => x.version)])).toEqual([[ids[0], 1, 'neither', 'Too loud', [1, 1]], [ids[1], 2, 'neither', 'Too much text', [2, 2]]])
    expect(s.store.get('select limit_tokens t, limit_ms ms from task where id=?', s.design.taskId)).toEqual({ t: limit.t * 3, ms: limit.ms * 3 })
    expect(s.files()).toHaveLength(6)
    // The owner's words reached the Designer, and it could not show the old pages again.
    const texts = s.service.requests.at(-1)!.messages.map(m => m.content ?? '')
    expect(texts.filter(t => t.startsWith('The owner picked neither direction'))).toHaveLength(2)
    expect(texts.join('\n')).toContain('the owner has already seen this version of direction A and B')
    expect((await s.thread()).steps.filter(x => x.kind === 'owner').map(x => x.target)).toEqual(['Too loud', 'Too much text'])
    await s.decide(last.decision.id, 'A')
    expect(s.store.all('select v.version from task t join file_version v on v.id=t.picked_version_id')).toEqual([{ version: 3 }])
  })

  it('refuses to show pages that are missing, that nobody looked at, or while a message waits', async () => {
    const said: string[] = []
    const then = (next: Reply) => (r: ModelRequest) => { said.push(toolSays(r)); return next }
    const s = await studio(designer([SHOW, then(LOOK), then(save('A')), SHOW, then(save('B')), SHOW, then(LOOK), LOOK, then(save('A', 2)), SHOW, then(LOOK), SHOW]))
    s.engine.start()
    const q = await s.asked()
    expect(said.map(t => t.slice(0, 80))).toEqual([
      expect.stringContaining('direction A and direction B is not saved yet'), expect.stringContaining('direction A and direction B is not saved yet'), expect.stringContaining('direction B is not saved yet'),
      expect.stringContaining('you have not looked at the newest versions yet'), expect.stringContaining('you have already seen these versions'), expect.stringContaining('you have not looked at the newest versions yet'),
    ])
    expect(q.decision!.directions.map(d => d.version)).toEqual([2, 1])
    expect(s.service.requests[0]!.tools!.map(t => t.function.name)).toEqual(['read_file', 'list_files', 'save_direction', 'look_at_pages', 'show_directions', 'ask_owner'])
  })

  it('waits for its pictures without a run, and can be stopped there', async () => {
    const s = await studio(designer([save('A'), save('B'), LOOK]), { work: () => {} })
    s.engine.start()
    await until('the camera has both', () => s.camera.jobs.length === 2)
    expect(await s.thread()).toMatchObject({ task: { state: 'waiting', waitsForCamera: true, runningSince: null } })
    expect((await s.thread()).steps.at(-1)).toMatchObject({ tool: 'look_at_pages', state: 'running', title: null, target: 'Waits for the page camera' })
    // The check of every minute leaves it alone.
    s.engine.check()
    expect(stateOf(s.engine, s.design.taskId)).toBe('waiting')
    await s.b.post(`/api/tasks/${s.design.taskId}/stop`, { requestId: 'request-stop' })
    expect(s.store.all('select state from look')).toEqual([{ state: 'stopped' }])
    expect((await s.thread()).steps.find(x => x.tool === 'look_at_pages')).toMatchObject({ state: 'failed', detail: { error: 'The task was stopped before the pictures came.' } })
    // The pages leave the folder of the camera.
    await until('the folder is empty', () => readdirSync(s.camera.IN).length === 0)
  })

  it('is stopped at a limit without "Accept as it is", even with both pages saved', async () => {
    const s = await studio(designer([save('A'), save('B'), { text: 'Hm.' }, { text: 'Hm.' }, { text: 'Hm.' }]))
    s.engine.start()
    const q = await s.asked()
    expect([q.reason, q.choices.map(c => c.id)]).toEqual(['no_hand_in', ['more', 'stop']])
    expect((await s.b.post(`/api/questions/${q.id}/answer`, { requestId: 'request-acc', answer: 'accept' })).statusCode).toBe(400)
    expect(s.service.requests.at(-1)!.messages.at(-1)!.content).toContain('Save both pages with save_direction')
  })
})

describe('a second pair of pages', () => {
  const C_TASK = 'Draw two new directions. Write direction B to design/direction-b.html and direction C to design/direction-c.html.'
  const textOf = (r: ModelRequest) => r.messages[1]!.content!

  it('is A and B again, whatever letters the task uses, and the earlier pick stays', async () => {
    const said: string[] = []
    const wrong = call('save_direction', { direction: 'C', name: 'Idea', line: 'x', html: html('c') })
    const second = [save('B', 2), (r: ModelRequest) => { said.push(toolSays(r)); return wrong }, (r: ModelRequest) => { said.push(toolSays(r)); return save('A', 2) }, (r: ModelRequest) => { said.push(toolSays(r)); return LOOK }, SHOW]
    const s = await studio(r => (textOf(r).includes('direction C') ? designer(second) : designer(ROUND()))(r))
    s.engine.start()
    const first = await s.asked()
    await s.decide(first.id, 'A')
    const again = s.engine.createTasks(s.design.projectId, [{ key: 'again', agentId: s.designer, title: 'Two new ones', instructions: C_TASK }]).again!
    const q = await s.asked()
    expect(q).toMatchObject({ kind: 'decision', taskId: again.taskId })
    expect(q.decision!.directions.map(d => [d.letter, d.name, d.version])).toEqual([['A', 'Idea A2', 2], ['B', 'Idea B2', 2]])
    expect(said).toEqual([
      'Saved direction B as "design/direction-b.html" version 2. Direction A is not saved yet. Save it next, as a different page, with "direction": "A".',
      expect.stringContaining('there are only "A" and "B". Your first page is "A"'),
      'Saved direction A as "design/direction-a.html" version 2.',
    ])
    const openings = s.service.requests.map(textOf)
    expect(openings[0]).not.toContain('There is no other letter.')
    expect(openings.at(-1)).toContain('This project already has page directions from an earlier task. They stay saved as older versions. Save your own two pages as direction "A" and direction "B"')
    // The first pick is still the first page.
    expect((await s.decision(first.id)).decision).toMatchObject({ answer: { pick: 'A' }, directions: [{ version: 1, name: 'Idea A1' }, { version: 1 }] })
    await s.decide(q.id, 'B')
    expect(s.store.all('select f.path, v.version from task t join file_version v on v.id=t.picked_version_id join file f on f.id=v.file_id order by t.rowid')).toEqual([{ path: 'design/direction-a.html', version: 1 }, { path: 'design/direction-b.html', version: 2 }])
    const steps = (await s.get<ThreadAnswer>(`/api/threads/${again.threadId}`)).steps
    expect(steps.filter(x => x.tool === 'save_direction' && x.state === 'ok').map(x => x.target)).toEqual(['design/direction-b.html version 2', 'design/direction-a.html version 2'])
  })

  it('the coordinator is told so too, also when the owner wrote its instructions', async () => {
    const s = await studio(plays({ coordinator: [call('finish', { message: 'Yes.' })] }))
    s.store.write(() => saveAgent(s.store, s.coordinator, { ...fieldsOf(mustAgent(s.store, s.coordinator)), prompt: 'You are the coordinator. My own words.' }))
    s.engine.start()
    await s.b.post(`/api/projects/${s.design.projectId}/posts`, { requestId: 'request-chat', text: 'Two new ones' })
    await until('it was read', () => s.service.requests.some(r => roleOf(r) === 'coordinator'))
    expect(s.service.requests.find(r => roleOf(r) === 'coordinator')!.messages[0]!.content).toContain('never give it other letters or file names')
  })
})

it('a page is saved also when the words about it are too long', async () => {
  const long = 'A calm page that explains the product, '.repeat(9)
  const s = await studio(designer([call('save_direction', { direction: 'A', name: `The\nname ${'x'.repeat(80)}`, line: long, html: html('a') }), save('B'), LOOK, SHOW]))
  s.engine.start()
  const [a] = (await s.asked()).decision!.directions
  expect(a).toMatchObject({ letter: 'A', version: 1, name: 'The name…' })
  expect(a!.line.length).toBeLessThanOrEqual(200)
  expect(a!.line).toMatch(/^A calm page that explains the product, .*\w…$/)
})

it('shortens to one line, after a whole word', () => {
  expect(shortLine(' two\n\tlines\u2028here ', 60)).toBe('two lines here')
  expect(shortLine('exactly ten', 11)).toBe('exactly ten')
  expect(shortLine('one two three', 9)).toBe('one two…')
  expect(shortLine('one two three', 8)).toBe('one two…')
  expect(shortLine('one, two', 6)).toBe('one…')
  expect(shortLine('x'.repeat(20), 10)).toBe(`${'x'.repeat(9)}…`)
  expect(shortLine('😀'.repeat(10), 9)).not.toMatch(/\p{Cs}/u)
  expect(shortLine('😀'.repeat(10), 10)).not.toMatch(/\p{Cs}/u)
})

describe('the same page again and again', () => {
  const saves = (s: Studio) => s.files().filter(f => f.startsWith('design/direction-b')).length

  it('ends with a question after four times, and "Try again" says what is missing', async () => {
    let told = ''
    const s = await studio(designer([save('B', 1), save('B', 2), save('B', 3), save('B', 4), save('B', 5), r => { told = r.messages.at(-1)!.content!; return save('A') }, LOOK, SHOW]))
    s.engine.start()
    const q = await s.asked()
    expect(q).toMatchObject({ kind: 'engine', reason: 'repeats', choices: [{ id: 'more', label: 'Try again' }, { id: 'stop', label: 'Stop' }] })
    expect(q.text).toBe('The Designer tried to save direction B 5 times in a row and does not get on, so it was stopped. Saved so far: design/direction-b.html (version 4).')
    expect([saves(s), s.service.requests.length]).toEqual([4, 5])
    expect((await s.thread()).steps.filter(x => x.tool === 'save_direction').map(x => x.state)).toEqual(['ok', 'ok', 'ok', 'ok', 'failed'])
    expect((await s.thread()).steps.at(-1)).toMatchObject({ kind: 'question' })
    s.engine.answerQuestion(q.id, 'more')
    await until('it asks to pick', () => s.engine.openQuestions().some(x => x.kind === 'decision'))
    expect(told).toContain('Do not save that one again now. Direction A is not saved yet.')
  })

  it('also counts saves that were refused, and letters that do not exist', async () => {
    const bad = call('save_direction', { direction: 'B', name: 'x', line: 'x', html: '<p>not a page' })
    const c = call('save_direction', { direction: 'C', name: 'x', line: 'x', html: html('c') })
    const s = await studio(designer([save('B'), c, bad, c, bad]))
    s.engine.start()
    expect((await s.asked()).reason).toBe('repeats')
    expect(saves(s)).toBe(1)
  })

  it('does not count pages in turn, or after a look', async () => {
    const s = await studio(designer([save('A'), save('B'), save('A', 2), save('B', 2), LOOK, save('B', 3), save('B', 4), save('B', 5), save('B', 6), LOOK, save('B', 7), LOOK, SHOW]))
    s.engine.start()
    expect((await s.asked()).kind).toBe('decision')
    expect(saves(s)).toBe(7)
  })
})

describe('a pick', () => {
  const picked = async (): Promise<[Studio, string]> => {
    const s = await studio(designer(ROUND()))
    s.engine.start()
    return [s, (await s.asked()).id]
  }

  it('counts once when two answers come at the same time, and a repeated request gets the first answer', async () => {
    const [s, id] = await picked()
    const both = await Promise.all([s.decide(id, 'A', undefined, 'request-one'), s.decide(id, 'B', undefined, 'request-two')])
    expect(both.map(r => r.statusCode).sort()).toEqual([200, 409])
    expect(both.find(r => r.statusCode === 409)!.json().error).toBe('already_answered')
    expect(s.store.all('select answer from decision_answer')).toHaveLength(1)
    const again = await s.decide(id, 'A', undefined, 'request-one')
    expect(again.json()).toEqual(both[0]!.json())
    expect(s.store.all(`select text from post`)).toHaveLength(1)
    expect((await s.decide('nothing', 'A')).statusCode).toBe(404)
  })

  it('also works over the route of every question, where "neither" says that words are missing', async () => {
    const [s, id] = await picked()
    const answer = (text: string, n: number) => s.b.post(`/api/questions/${id}/answer`, { requestId: `request-q${n}`, answer: text })
    expect([(await answer('neither', 1)).statusCode, (await answer('C', 2)).statusCode, (await answer('B', 3)).statusCode]).toEqual([400, 400, 200])
    expect(stateOf(s.engine, s.design.taskId)).toBe('done')
  })

  it('can be undone while nobody has the file, and later not', async () => {
    const [s, id] = await picked()
    expect((await s.undo(id)).json()).toMatchObject({ error: 'bad_input', message: 'There is no pick to undo here.' })
    await s.decide(id, 'A')
    expect((await s.decision(id)).decision).toMatchObject({ canUndo: true, answer: { pick: 'A' } })
    expect((await s.undo(id)).json()).toMatchObject({ undone: true })
    expect(await s.decision(id)).toMatchObject({ open: true, decision: { answer: null, canUndo: false }, undone: [{ pick: 'A' }], task: { state: 'needs_you' } })
    expect((await s.question())!.id).toBe(id)
    expect((await s.thread()).steps.some(x => x.kind === 'result')).toBe(false)
    // What waits now gets the second pick.
    const next = s.next()
    expect(stateOf(s.engine, next.taskId)).toBe('waiting')
    await s.decide(id, 'B')
    await until('it is done', () => stateOf(s.engine, next.taskId) === 'done')
    expect((await s.get<ThreadAnswer>(`/api/threads/${next.threadId}`)).inputs.map(i => i.path)).toEqual(['design/direction-b.html'])
    const late = await s.undo(id)
    expect([late.statusCode, late.json()]).toEqual([409, { error: 'in_use', message: 'The picked page was already handed on to "Build it", so the pick cannot be undone. Write in the project chat what should change.' }])
    expect((await s.decision(id)).decision).toMatchObject({ canUndo: false, answer: { pick: 'B' } })
    expect((await s.get<PostsAnswer>(`/api/projects/${s.design.projectId}/posts`)).posts.map(p => p.text.slice(0, 24))).toEqual(['You picked direction A, ', 'You took back your pick ', 'You picked direction B, ', 'Finished "Build it": doc'])
  })
})

describe('without a working camera', () => {
  it('asks the owner with the command, tries again with the same job, and costs no time', async () => {
    const s = await studio(designer(ROUND()), { camera: false, silentMs: 50 })
    s.engine.start()
    const q = await s.asked()
    expect(q).toMatchObject({ kind: 'engine', reason: 'camera', decision: null, choices: [{ id: 'more', label: 'Try again' }, { id: 'without', label: 'Go on without pictures' }, { id: 'stop', label: 'Stop' }] })
    expect(q.text).toContain('"pnpm camera"')
    expect(q.text).toContain('docker compose up -d camera')
    const used = (await s.thread()).task!.used.ms
    expect((await s.thread()).steps.find(x => x.tool === 'look_at_pages')).toMatchObject({ state: 'failed', detail: { error: 'No pictures came from the page camera.' } })
    s.camera.state.on = true
    await s.b.post(`/api/questions/${q.id}/answer`, { requestId: 'request-again', answer: 'more' })
    await until('the pictures came', () => s.store.get(`select 1 from look where state='done'`) !== undefined)
    await until('it asks to pick', () => s.engine.openQuestions().length === 1)
    expect(s.store.all('select state from look')).toEqual([{ state: 'done' }])
    expect(s.camera.jobs).toHaveLength(2)
    expect(s.store.get<{ n: number }>(`select max(created_at)-min(created_at) n from question`)!.n).toBeGreaterThan(0)
    expect((await s.thread()).task!.used.ms - used).toBeLessThan(s.store.get<{ n: number }>('select closed_at-created_at n from look')!.n)
  })

  it('goes on without pictures when the owner says so, and the decision tells it', async () => {
    let told = ''
    const s = await studio(designer([...ROUND().slice(0, 3), LOOK, r => { told = toolSays(r); return SHOW }]), { camera: false, silentMs: 50 })
    s.engine.start()
    s.engine.answerQuestion((await s.asked()).id, 'without')
    await until('it asks to pick', () => s.store.get('select 1 from decision') !== undefined)
    expect(told).toContain('the owner chose to go on without pictures')
    expect((await s.question())!.decision).toMatchObject({ looked: false, directions: [{ pictures: [] }, { pictures: [] }] })
    expect(s.service.requests.some(hasParts)).toBe(false)
  })

  it.each([
    ['the page is too slow', '{"ok":false,"why":"slow"}', 'A page took too long'],
    ['the answer is nonsense', 'nonsense', 'not a usable picture'],
  ])('tries twice when %s', async (_name, report, why) => {
    const s = await studio(designer(ROUND()), { work: (id, put) => put(`${id}.json`, report) })
    s.engine.start()
    const q = await s.asked()
    expect([q.reason, q.text]).toEqual(['camera', expect.stringContaining(why)])
    expect(new Set(s.camera.jobs.map(j => j.id)).size).toBe(4)
    expect(s.store.all('select state, tries from look')).toEqual([{ state: 'failed', tries: 2 }])
    s.engine.answerQuestion(q.id, 'stop')
    expect(stateOf(s.engine, s.design.taskId)).toBe('stopped')
  })
})

describe.each(FORMATS)('pictures for the model (%s)', format => {
  const A = shot('laptop', 'a').toString('base64')

  it('go out as the format wants them, only the newest look, and never into the database', async () => {
    const s = await studio(designer([save('A'), save('B'), LOOK, save('A', 2), LOOK, SHOW]), { format })
    s.engine.start()
    await s.asked()
    const with4 = s.service.requests.filter(hasParts)
    expect(with4).toHaveLength(3)
    for (const r of with4) expect(r.messages.flatMap(m => m.parts ?? [])).toHaveLength(4)
    const last = s.service.requests.at(-1)!.messages
    expect(last.map(m => m.content).filter(t => t?.startsWith('(Here were pictures'))).toHaveLength(1)
    expect(last.findLast(m => m.role === 'user')!.content).toContain('This is look 2 of at most 3')

    const raw = format === 'openai'
      ? (s.service as Awaited<ReturnType<typeof fakeZai>>).all.at(-1)!.messages.at(-1)!.content as unknown as { type: string; text?: string; image_url?: { url: string } }[]
      : ((s.service as Awaited<ReturnType<typeof fakeAnthropic>>).bodies.at(-1)! as AnthropicBody).messages.at(-1)!.content
    const pictures = raw.filter(b => b.type === (format === 'openai' ? 'image_url' : 'image'))
    expect(pictures).toHaveLength(4)
    expect(pictures[0]).toEqual(format === 'openai' ? { type: 'image_url', image_url: { url: `data:image/png;base64,${A}` } } : { type: 'image', source: { type: 'base64', media_type: 'image/png', data: A } })
    if (format === 'anthropic') expect(raw.map(b => b.type)).toEqual(['tool_result', 'image', 'image', 'image', 'image', 'text'])

    const saved = s.store.all<{ body: string }>(`select body from message where kind='look'`)
    expect(saved).toHaveLength(2)
    expect(saved.every(m => m.body.length < 3000 && !m.body.includes(A.slice(0, 60)))).toBe(true)
    // One picture of 5 KB in base64 would count thousands of tokens as text. Here each counts the fixed number.
    const spend = s.store.all<{ reserved: number; tokens: number }>('select reserved_micros reserved, tokens_in tokens from spend order by id')
    const price = format === 'openai' ? GLM.price! : CLAUDE.price!
    const input = (spend[3]!.reserved - 48_000 * price.output / 1e6) / (Math.max(price.input, price.cacheWrite ?? 0) / 1e6)
    expect(input).toBeGreaterThan(4 * PICTURE_TOKENS)
    expect(input).toBeLessThan(4 * PICTURE_TOKENS + 5000)
  })

  it.each([400, 415, 422])('are left out for good after a refusal with %i, which costs nothing', async status => {
    const s = await studio(designer([...ROUND().slice(0, 3), LOOK, SHOW]), { format })
    s.service.state.noPictures = status
    s.engine.start()
    const q = await s.asked()
    expect(q.decision!.looked).toBe(false)
    expect(s.store.all('select refused, micros from spend where refused is not null')).toEqual([{ refused: status, micros: 0 }])
    expect(s.store.get('select count(*) n from spend')).toEqual({ n: 6 })
    expect((await s.get<ModelsAnswer>('/api/models')).models[0]!.readsPictures).toBe('no')
    const texts = s.service.requests.at(-1)!.messages.map(m => m.content ?? '').join('\n')
    expect(texts).toContain('the AI model that you think with cannot read pictures')
    expect(q.kind).toBe('decision')
  })

  it('are not blamed when the request is refused without them too', async () => {
    const s = await studio(r => r.messages.some(m => /^\(There were pictures|^Here are your pages/.test(m.role === 'user' ? m.content ?? '' : '')) ? { status: 400 } : designer(ROUND())(r), { format })
    s.engine.start()
    expect((await s.asked()).reason).toBe('provider')
    expect((await s.get<ModelsAnswer>('/api/models')).models[0]!.readsPictures).toBe('unknown')
    expect(s.store.all('select blind from look')).toEqual([{ blind: 0 }])
  })

  it.each([
    ['yes', { text: 'From left to right: **Yellow**, blue and red.' }, 'answered', null, 'From left to right: **Yellow**, blue and red.'],
    ['no', { text: 'I cannot see a picture.' }, 'answered', null, 'I cannot see a picture.'],
    ['no', { text: 'I don\u2019t see one.' }, 'answered', null, 'I don\u2019t see one.'],
    ['no', { status: 400, text: 'bad image' }, 'refused', 400, 'bad image'],
    // It saw something, or guessed. One odd answer proves nothing.
    ['unknown', { text: 'Gold, navy and crimson.' }, 'answered', null, 'Gold, navy and crimson.'],
    ['unknown', { text: 'Red, blue, yellow.' }, 'answered', null, 'Red, blue, yellow.'],
    ['unknown', { status: 429, text: 'slow down' }, 'no_answer', 429, 'slow down'],
    ['unknown', { status: 500 }, 'no_answer', 500, null],
    ['unknown', { text: '', finish: 'length' }, 'no_answer', null, null],
  ] as const)('the test of a model finds out: %s, from %o', async (found, reply, kind, status, said) => {
    const { service, options } = await brain(format, designer([save('A'), save('B'), LOOK, SHOW]))
    service.state.colour = reply as Reply
    const c = await openCompany(options)
    open.add(c)
    const b = await c.owner()
    expect((await b.post(`/api/models/${c.first().model}/test`, { requestId: 'request-test' })).json()).toMatchObject({ result: 'works' })
    const text = (await b.get('/api/models')).body
    const m = (JSON.parse(text) as ModelsAnswer).models[0]!
    expect([m.readsPictures, m.pictureTest!.kind, m.pictureTest!.status]).toEqual([found, kind, status])
    if (said === null) expect(m.pictureTest!.said).toBeNull()
    else expect(m.pictureTest!.said).toContain(said)
    // The stand-in repeats the key in every refusal.
    const keys = service.headers.flatMap(h => [h.authorization?.slice(7), h['x-api-key'] as string | undefined]).filter(k => k !== undefined)
    expect(keys.length).toBeGreaterThan(0)
    for (const key of keys) expect(text).not.toContain(key)
    if (found !== 'no') return
    // A model that cannot see is never sent a picture, and no camera is needed.
    c.give(c.designer, 'Design', 'x')
    c.engine.start()
    await until('it asks to pick', () => c.engine.openQuestions().length === 1)
    expect(c.engine.openQuestions()[0]!.kind).toBe('decision')
    expect(c.store.get('select looked from decision')).toEqual({ looked: 0 })
    expect(service.requests.some(hasParts)).toBe(false)
  })
})

it('a refusal is not blamed on the picture when the same question is refused without it, and a later test can take back a "no"', async () => {
  const { service, options } = await brain('openai', designer(ROUND()))
  const c = await openCompany(options)
  open.add(c)
  const b = await c.owner()
  let n = 0
  const test = async () => {
    await b.post(`/api/models/${c.first().model}/test`, { requestId: `request-${++n}` })
    return ((await b.get('/api/models')).json() as ModelsAnswer).models[0]!
  }
  service.state.colour = { status: 400 }
  expect((await test()).readsPictures).toBe('no')
  // Without any answer the last thing that was known holds.
  service.state.colour = { status: 500 }
  expect(await test()).toMatchObject({ readsPictures: 'no', pictureTest: { kind: 'no_answer', status: 500 } })
  service.state.colour = service.state.colourless = { status: 400, text: 'reasoning_effort is wrong' }
  const refused = await test()
  expect(refused).toMatchObject({ readsPictures: 'unknown', pictureTest: { kind: 'refused', status: 400 } })
  expect(refused.pictureTest!.said).toContain('reasoning_effort is wrong')
  service.state.colour = { text: 'yellow, blue, red' }
  expect((await test()).readsPictures).toBe('yes')
})

it('words from outside are short, in one line, and have no key in them, whole or half hidden', () => {
  expect(shownWords('1210:\n bad\u0000 key my-key!', 'my-key')).toBe('1210: bad key [hidden]!')
  expect(shownWords('Incorrect API key provided: sk-ab****yz. And 0123456789abcdef.0123456789ABCDEF', null)).toBe('Incorrect API key provided: [hidden] And [hidden]')
  expect(shownWords('word '.repeat(100), null)).toHaveLength(201)
  expect(shownWords(' \n', null)).toBeNull()
  const e = new ModelRefusal('request', 400, 0, undefined, 'the text of the service')
  expect(e.said(null)).toBe('the text of the service')
  expect(JSON.stringify(e) + inspect(e, { showHidden: true }) + String(e)).not.toContain('the text of the service')
})

it('counts a new picture on top of the numbers of the last call', () => {
  const picture = { type: 'image' as const, data: 'a'.repeat(64), mimeType: 'image/png' }
  const messages = [{ role: 'user' as const, content: 'x' }]
  const store = (row: object | undefined) => ({ get: () => row }) as unknown as Parameters<typeof inputBound>[0]
  const first = inputBound(store(undefined), 't', 'm', messages, [], {})
  const next = [...messages, { role: 'user' as const, content: 'Look', parts: [picture, picture] }]
  const closer = inputBound(store({ tokens_in: 5, start_hash: first.hash, start_count: 1, model_id: null }), 't', 'm', next, [], {})
  expect(closer.tokens).toBeGreaterThan(2 * PICTURE_TOKENS + 5)
  expect(closer.tokens).toBeLessThan(2 * PICTURE_TOKENS + 500)
  expect(inputBound(store(undefined), 't', 'm', next, [], {}).tokens).toBeGreaterThan(2 * PICTURE_TOKENS)
})

it('comes once to a folder of layout 5, where the work in progress goes on', async () => {
  const { dataDir } = oldFolder({ layout: 5 })
  const zai = await fakeZai(r => {
    checkHistory(r.messages)
    return roleOf(r) === 'designer' ? designer(ROUND())(r) : r.messages.filter(m => m.role === 'assistant').length > (r.messages[1]!.content!.includes('Ask it') ? 0 : 1) ? call('hand_in') : call('write_file', { path: 'docs/x.md', content: 'x' })
  })
  const camera = fakeCamera(dataDir)
  open.add(camera)
  for (const start of [1, 2]) {
    const c = await openCompany({ dir: dataDir, zai, saveKeys: false })
    open.add(c)
    expect(c.store.db.pragma('user_version', { simple: true })).toBe(13)
    expect(c.store.db.pragma('foreign_key_check')).toEqual([])
    expect(c.store.all(`select builtin, prompt=? old from agent where builtin in ('designer','product-manager') order by rowid`, 'You are the Product Manager of before.')).toEqual([{ builtin: 'product-manager', old: 1 }, { builtin: 'designer', old: 0 }])
    if (start === 1) {
      expect(c.store.all('select id, answer from question order by rowid')).toEqual([{ id: 'q1', answer: 'Yes' }, { id: 'q2', answer: null }])
      expect(c.store.all('select kind from message where task_id=? order by seq', 't').map(m => (m as { kind: string }).kind)).toEqual(['opening', 'model', 'tool'])
      c.engine.start()
      expect(c.engine.answerQuestion('q2', 'Red')).toBe(true)
      await until('the old work is done', () => ['t', 't2'].every(id => stateOf(c.engine, id) === 'done'))
      c.engine.createTasks('p', [{ key: 'd', agentId: c.designer, title: 'Design', instructions: 'x', needs: ['t'] }])
      await until('it asks to pick', () => c.engine.openQuestions().length === 1)
    } else c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'A')
    await c.close()
  }
})

describe.each(FORMATS)('a killed server (%s)', format => {
  type Kill = NonNullable<CompanyPlan['kill']>
  it.each([
    ['while a page is saved', { event: 'file.saved', nth: 2 }],
    ['after the look was asked for, before the job', { event: 'look.asked' }],
    ['while the camera works', 'camera'],
    ['after the pictures, before the next run', { event: 'look.done' }],
    ['in the first call with the pictures', { event: 'spend.reserved', nth: 4 }],
    ['when both directions are shown', { event: 'decision.asked' }],
    ['when the owner picks', { event: 'decision.answered' }],
    ['when the picked page was handed on', { event: 'task.input_arrived' }],
  ] as [string, Kill | 'camera'][])('%s: nothing is lost and nothing is doubled', async (_name, kill) => {
    const dir = tempDir()
    const { service, options } = await brain(format, designer(ROUND()))
    const seed = await openCompany({ ...options, dir, account: false })
    // A call that is cut counts at its highest cost, so there must be room for one more.
    seed.engine.setLimits({ runMicros: 5_000_000 })
    const design = seed.give(seed.designer, 'Design', 'Draw it.')
    seed.engine.createTasks(design.projectId, [{ key: 'n', agentId: seed.manager, title: 'Build', instructions: 'x', needs: [design.taskId] }])
    await seed.close()

    let camera: FakeCamera | undefined
    const run = async (plan: Partial<CompanyPlan>, onStart?: (pid: number) => void) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./support/company-worker.ts', import.meta.url)), dir, JSON.stringify({ ...(format === 'openai' ? { zai: service.baseUrl } : {}), tavily: 'http://127.0.0.1:9/none', ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''
      for (const out of [child.stdout, child.stderr]) out.on('data', d => { output += d })
      onStart?.(child.pid!)
      const [code, signal] = await once(child, 'close') as [number | null, string | null]
      return { code, signal, output }
    }
    let victim = 0
    const { goodWork } = await import('./support/camera.ts')
    camera = fakeCamera(dir, (id, put) => {
      // The server dies while the first page is in the camera. The pictures come when it is gone.
      if (victim) { process.kill(victim, 'SIGKILL'); victim = 0 }
      goodWork(id, put)
    })
    open.add(camera)

    const late = kill !== 'camera' && ['decision.answered', 'task.input_arrived'].includes(kill.event)
    if (late) expect((await run({})).code).toBe(0)
    const cut = kill === 'camera' ? await run({}, pid => { victim = pid }) : await run({ kill, ...(late ? { pick: 'A' } : {}) })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    for (const plan of [{}, { pick: 'A' as const }, {}]) {
      const rest = await run(plan)
      expect(rest.code, rest.output).toBe(0)
    }

    const db = peek(dir)
    try {
      expect(db.all('select title, state from task order by rowid')).toEqual([{ title: 'Design', state: 'done' }, { title: 'Build', state: 'done' }])
      expect(db.all('select f.path, v.version from file_version v join file f on f.id=v.file_id order by v.rowid')).toEqual([{ path: 'design/direction-a.html', version: 1 }, { path: 'design/direction-b.html', version: 1 }, { path: 'docs/plan.md', version: 1 }])
      expect(db.all('select state, tries from look')).toEqual([{ state: 'done', tries: 0 }])
      expect(camera.jobs.map(j => j.id.at(-1)).sort()).toEqual(['a', 'b'])
      expect(db.one('select count(*) from picture')).toBe(4)
      expect(db.one(`select count(*) from message where kind='look'`)).toBe(1)
      expect(db.all('select kind, answer from question')).toEqual([{ kind: 'decision', answer: 'A' }])
      expect(db.one('select count(*) from decision_answer')).toBe(1)
      expect(db.all('select f.path from task_input i join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id')).toEqual([{ path: 'design/direction-a.html' }])
      expect(db.one(`select count(*) from post`)).toBe(2)
      expect(db.one(`select count(*) from event where type like 'check.%'`)).toBe(0)
      expect(db.one(`select count(*) from spend where state='open'`)).toBe(0)
      if (format === 'anthropic') expect((service as Awaited<ReturnType<typeof fakeAnthropic>>).wrong).toEqual([])
    } finally { db.close() }
    rmSync(dir, { recursive: true, force: true })
  })
})
