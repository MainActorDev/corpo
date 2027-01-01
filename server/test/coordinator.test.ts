// The coordinator, and the whole way from a question in the chat to a brief, also through crashes.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { PostsAnswer, ProjectAnswer, ProjectsAnswer, QuestionsAnswer, ThreadAnswer } from '../src/api-types.ts'
import { addSkill, changeSkill, MAX_RULES, setUse } from '../src/engine/skills.ts'
import { openCompany, type Company } from './support/company.ts'
import type { CompanyPlan } from './support/company-worker.ts'
import { call, closeFakes, fakeTavily, fakeWeb, fakeZai, finish, page, plays, roleOf, step, turns, work, type ModelRequest, type Reply, type Script } from './support/fakes.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { anthropicAt, CLAUDE } from './support/models.ts'
import { checkHistory } from './support/model.ts'
import { peek, tempDir, until } from './support/setup.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const WORK = { researcher: [call('write_file', { path: 'docs/facts.md', content: 'Facts.' }), call('hand_in')], manager: [call('write_file', { path: 'docs/brief.md', content: 'Brief.' }), call('hand_in')] }

async function company(answer: (r: ModelRequest, n: number) => Reply | Promise<Reply>) {
  const zai = await fakeZai((r, n) => {
    checkHistory(r.messages)
    return answer(r, n)
  })
  const c = await openCompany({ zai })
  open.add(c)
  const projectId = c.engine.createProject('Landing page', 'More people try the product.')
  const b = await c.owner()
  let n = 0
  const url = `/api/projects/${projectId}`
  return {
    ...c, zai, projectId, b, url,
    say: async (text: string) => (await b.post(`${url}/posts`, { requestId: `request-${n++}`, text })).json(),
    chat: async () => ((await b.get(`${url}/posts`)).json() as PostsAnswer).posts,
    project: async () => (await b.get(url)).json() as ProjectAnswer,
    asked: () => zai.requests.filter(r => roleOf(r) === 'coordinator'),
    routings: () => c.store.all<{ id: string; state: string }>('select id, state from task where routing=1 order by rowid'),
    quiet: () => until('nothing works', () => !c.store.get(`select 1 from run where state in ('queued','working')`)),
  }
}

describe('the skills behind finished work', () => {
  const SIGN = { id: 'sign', label: 'Last line', kind: 'text' as const, value: 'Bye.', choices: [] }
  const draft = (name: string, body: string) => ({ name, description: 'Use it.', body, files: [], settings: [SIGN], broken: null })
  const opens = (name: string, path: string) => [call('open_skill', { name }), call('write_file', { path, content: 'Text.' }), call('hand_in')]

  it('are told to the coordinator as the task had them, and only those that were used', async () => {
    let note = ''
    const c = await company(plays({
      coordinator: turns([step(work('researcher', 'Facts'), work('product manager', 'Brief'))], [finish()]),
      // The owner changes the skill while the agent works by it.
      researcher: [call('open_skill', { name: 'note' }), () => { c.store.write(() => changeSkill(c.store, note, 1, draft('note', 'A new rule.'))); return call('write_file', { path: 'docs/facts.md', content: 'Facts.' }) }, call('hand_in')], manager: [call('write_file', { path: 'docs/brief.md', content: 'Brief.' }), call('hand_in')],
    }))
    c.store.write(() => {
      const { skillId } = addSkill(c.store, draft('note', 'End with the last line.'))
      const other = addSkill(c.store, draft('other', 'Nobody opened this.')).skillId
      const house = addSkill(c.store, draft('house', 'Write short.')).skillId
      setUse(c.store, skillId, c.researcher, { on: true, use: 'fits', values: { sign: 'Ask \"us\".' } })
      setUse(c.store, other, c.researcher, { on: true, use: 'fits', values: {} })
      setUse(c.store, house, c.manager, { on: true, use: 'always', values: {} })
      note = skillId
    })
    c.engine.start()
    await c.say('Use only these facts: one, two')
    await c.quiet()
    expect(c.asked()).toHaveLength(2)
    const [first, second] = c.asked().map(r => r.messages[1]!.content!)
    expect(first).not.toContain('Skills behind this work')
    expect(second).toContain('- "Facts" used note, version 1, with these settings: Last line: "Ask \\"us\\"."\n- "Brief" used house, version 1, with these settings: Last line: "Bye."')
    expect(second).toContain('[skill note, version 1 begins]\nEnd with the last line.\n[skill note, version 1 ends]')
    expect(second).toContain('Write short.')
    expect(second).toContain('Do not send work back for it')
    expect(second).not.toContain('Nobody opened this.')
    expect(second).not.toContain('A new rule.')
  })

  it('are cut when they are long, and the cut is said', async () => {
    const c = await company(plays({ coordinator: turns([step(work('researcher', 'Facts'))], [finish()]), researcher: opens('long', 'docs/facts.md') }))
    c.store.write(() => setUse(c.store, addSkill(c.store, draft('long', `${'a'.repeat(MAX_RULES)}THE END`)).skillId, c.researcher, { on: true, use: 'fits', values: {} }))
    c.engine.start()
    await c.say('Go')
    await c.quiet()
    const text = c.asked().at(-1)!.messages[1]!.content!
    expect(text).toContain('a\n[cut, the skill has more rules than you see here]')
    expect(text).not.toContain('THE END')
  })

  it('leave the text as it was when there are none', async () => {
    const c = await company(plays({ coordinator: turns([step(work('researcher', 'Facts'))], [finish()]), ...WORK }))
    c.engine.start()
    await c.say('Go')
    await c.quiet()
    expect(c.asked().at(-1)!.messages[1]!.content).toMatch(/docs\/facts\.md" version 1\n\nDecide what happens next in this request, with one tool call\.$/)
  })
})

describe('a message in the project chat', () => {
  it('opens one thread, and the chat tells of it and of its end', async () => {
    const c = await company(plays({ coordinator: turns([step(work('researcher', 'Find facts'))], [finish('The facts are in docs/facts.md.')]), ...WORK }))
    c.engine.start()
    expect(await c.say('Find out what others do')).toEqual({ postId: expect.any(String), delivered: true, delivery: 'waiting', asOf: expect.any(String) })
    await until('the request is finished', () => c.store.get(`select 1 from work_request where state='finished'`) !== undefined)
    const posts = await c.chat()
    expect(posts.map(p => [p.author, p.agent?.name, p.text, p.delivery])).toEqual([
      ['owner', undefined, 'Find out what others do', 'delivered'], ['agent', 'Coordinator', 'This is next.\nNext: Researcher, "Find facts".', 'none'],
      ['agent', 'Researcher', 'Finished "Find facts": docs/facts.md version 1.', 'none'], ['agent', 'Coordinator', 'The facts are in docs/facts.md.', 'none'],
    ])
    const project = await c.project()
    expect(project.threads.map(t => [t.title, t.task!.agent.name, t.task!.state])).toEqual([['Find facts', 'Researcher', 'done']])
    expect(posts[2]!.finished).toEqual({ taskId: project.threads[0]!.task!.id, threadId: project.threads[0]!.id, title: 'Find facts', files: [expect.objectContaining({ path: 'docs/facts.md', version: 1, untrusted: false })] })
    // The coordinator's own thread is in no list, and its work is not counted as work of the project.
    expect(project.coordinator).toBeNull()
    const { projects } = (await c.b.get('/api/projects')).json() as ProjectsAnswer
    expect(projects[0]).toMatchObject({ goal: 'More people try the product.', tasks: { done: 1, waiting: 0, queued: 0, working: 0, needs_you: 0, stopped: 0 } })

    const { messages, tools, ...rest } = c.asked()[0]!
    expect(rest).toMatchObject({ reasoning_effort: 'low', max_tokens: 8000 })
    expect(tools!.map(t => t.function.name)).toEqual(['list_files', 'read_file', 'start_step', 'finish', 'ask_owner'])
    expect(messages[1]!.content).toContain('More people try the product.')
    expect(messages[1]!.content).toContain('"Researcher": Finds facts on the web')
    expect(messages[1]!.content).not.toContain('"Coordinator"')
    expect(messages[2]).toEqual({ role: 'user', content: 'Message from the owner: Find out what others do' })
    // Every agent gets the goal.
    expect(c.zai.requests.find(r => roleOf(r) === 'researcher')!.messages[1]!.content).toMatch(/Your task: Find facts[\s\S]*Do: Find facts\.[\s\S]*as information[\s\S]*More people try the product/)
  })

  it('starts the next step only when the last one has ended, with exactly the files it names', async () => {
    const c = await company(plays({ ...WORK, coordinator: turns([step(work('RESEARCHER', 'Facts'))], [call('read_file', { path: 'docs/facts.md', version: 1 }), step(work('Product Manager', 'Brief', ['docs/facts.md 1']))], [finish()]) }))
    c.engine.start()
    await c.say('Compare and write a brief')
    await c.quiet()
    const all = (await c.project()).threads
    expect(all.map(t => [t.title, t.task!.state, t.task!.waitsFor.map(w => w.title)])).toEqual([['Facts', 'done', []], ['Brief', 'done', ['Facts']]])
    const brief = (await c.b.get(`/api/threads/${all[1]!.id}`)).json() as ThreadAnswer
    expect(brief.inputs.map(i => [i.path, i.version])).toEqual([['docs/facts.md', 1]])
    // In its second turn it saw the words of the owner, its reason, and how the step ended.
    const seen = c.asked()[1]!.messages
    expect(seen).toHaveLength(2)
    expect(seen[1]!.content).toContain('The open request, in the words of the owner:\n- "Compare and write a brief"')
    expect(seen[1]!.content).toContain('- 1. Step, because: "This is next.". "Facts", agent "Researcher", is finished, files: "docs/facts.md" version 1')
    expect(seen[1]!.content).toContain('What has just ended. Read the files that matter before you decide:\n- "Facts", agent "Researcher", is finished, files: "docs/facts.md" version 1')
    // The next message starts a new request, which sees the threads and the posts.
    await c.say('Do it again')
    await c.quiet()
    const again = c.asked().find(r => r.messages.some(m => m.content?.includes('Do it again')))!.messages[1]!.content!
    expect(again).toContain('"Facts", agent "Researcher", is finished, files: "docs/facts.md" version 1')
    expect(again).toContain('Owner: "Compare and write a brief"')
    expect(again).not.toContain('The open request')
    expect(c.store.all('select state from work_request')).toEqual([{ state: 'finished' }, { state: 'finished' }])
  })

  it('gets an answer from a finished file', async () => {
    const c = await company(plays({ coordinator: [call('read_file', { path: 'docs/facts.md' }), r => finish(`It says: ${r.messages.at(-1)!.content}`)], ...WORK }))
    c.give(c.researcher, 'Facts', 'Find them.', c.projectId)
    c.engine.start()
    await c.quiet()
    await c.say('What did we find?')
    await c.quiet()
    expect((await c.chat()).at(-1)).toMatchObject({ agent: { name: 'Coordinator' }, text: 'It says: Facts.', finished: null })
    expect((await c.project()).threads).toHaveLength(1)
  })

  it('can lead to a question, which belongs to the chat', async () => {
    const c = await company(plays({ coordinator: [call('ask_owner', { question: 'Which page?', choices: ['Home', 'Prices'] }), r => finish(`Fine: ${r.messages.at(-1)!.content}`)] }))
    c.engine.start()
    await c.say('Make it better')
    await until('it asks', () => c.engine.openQuestions().length === 1)
    const { questions: [q] } = (await c.b.get('/api/questions')).json() as QuestionsAnswer
    const project = await c.project()
    expect(q).toMatchObject({ text: 'Which page?', agent: { name: 'Coordinator' }, threadId: project.project.chatThreadId, threadTitle: 'Project chat' })
    expect(project.coordinator).toMatchObject({ state: 'needs_you', question: { id: q!.id } })
    await c.b.post(`/api/questions/${q!.id}/answer`, { requestId: 'request-a', answer: 'Prices' })
    await c.quiet()
    expect((await c.chat()).at(-1)!.text).toBe('Fine: The owner answered your question: Prices')
  })

  it('is only one at a time: what comes meanwhile is read together in the next one', async () => {
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const c = await company(async (r, n) => {
      if (n === 0) await held
      return finish(`Read ${r.messages.filter(m => m.content?.startsWith('Message from the owner')).length}`)
    })
    c.engine.start()
    await c.say('One')
    await until('it reads', () => c.zai.requests.length === 1)
    await Promise.all([c.say('Two'), c.say('Three')])
    expect(c.routings().map(r => r.state)).toEqual(['working'])
    expect((await c.chat()).map(p => p.delivery)).toEqual(['delivered', 'waiting', 'waiting'])
    expect((await c.project()).coordinator).toMatchObject({ state: 'working', runningSince: expect.any(Number) })
    go()
    await until('both are done', () => c.routings().length === 2 && c.routings().every(r => r.state === 'done'))
    expect((await c.chat()).filter(p => p.author === 'agent').map(p => p.text)).toEqual(['Read 1', 'Read 2'])
    expect(c.asked()[1]!.messages.slice(2).map(m => m.content)).toEqual(['Message from the owner: Two', 'Message from the owner: Three'])
    // Two projects do not wait for each other.
    const other = c.engine.createProject('Other')
    await c.b.post(`/api/projects/${other}/posts`, { requestId: 'request-other', text: 'Hello' })
    await c.quiet()
    expect(c.routings()).toHaveLength(3)
  })

  it('two posts at the same moment start one routing', async () => {
    const c = await company(() => finish('Yes'))
    await Promise.all([c.say('One'), c.say('Two'), c.say('Three')])
    expect(c.routings()).toHaveLength(1)
    c.engine.start()
    await until('all are read', () => !c.store.get(`select 1 from post where author='owner' and delivered_seq is null`))
    expect(c.routings()).toHaveLength(2)
  })

  it('is not read any more after a stop, and the next one is', async () => {
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const c = await company(async (_r, n) => { if (n === 0) await held; return finish('Yes') })
    c.engine.start()
    await c.say('One')
    await until('it reads', () => c.zai.requests.length === 1)
    await c.say('Two')
    const { coordinator } = await c.project()
    expect((await c.b.post(`/api/tasks/${coordinator!.taskId}/stop`, { requestId: 'request-stop' })).json()).toMatchObject({ stopped: true })
    go()
    await until('the next is done', () => c.routings().map(r => r.state).join() === 'stopped,done')
    expect((await c.chat()).map(p => p.text)).toEqual(['One', 'Two', 'Yes'])
  })
})

describe('an invalid decision', () => {
  it.each([
    ['no tool', { text: 'I will do it.' }, 'did not use a tool'],
    ['an unknown agent', step(work('Painter', 'Draw')), 'there is no agent "Painter"'],
    ['a file that does not exist', step(work('Researcher', 'A', ['docs/none.md 1'])), 'there is no file "docs/none.md" version 1'],
    ['a file without a version', call('start_step', { reason: 'x', tasks: [{ agent: 'Researcher', title: 'A', instructions: 'x', files: [{ path: 'docs/a.md' }] }] }), 'arguments are not right'],
    ['no reason', call('start_step', { reason: ' ', tasks: [work('Researcher', 'A')] }), 'arguments are not right'],
    ['a step without an agent', step(), 'arguments are not right'],
    ['two Designers in one step', step(work('Designer', 'A'), work('Designer', 'B')), 'the Designer can have only one task'],
    ['six agents', step(...Array.from({ length: 6 }, (_, i) => work('Researcher', `T${i}`))), 'arguments are not right'],
    ['the same title twice', step(work('Researcher', 'A'), work('Researcher', 'A')), 'the same title'],
    ['a tool it does not have', call('write_file', { path: 'a', content: 'b' }), 'unknown tool'],
  ] as [string, Reply, string][])('once is told to the coordinator, twice goes to the owner: %s', async (_name, bad, told) => {
    const c = await company(r => roleOf(r) === 'coordinator' ? bad : plays(WORK)(r))
    c.engine.start()
    await c.say('Please look at\nour prices')
    await c.say('And at theirs')
    await until('the owner is asked', () => c.engine.openQuestions().length === 1)
    expect(c.asked()).toHaveLength(2)
    expect(c.asked()[1]!.messages.at(-1)!.content).toContain(told)
    expect((await c.project()).threads).toEqual([])
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ kind: 'engine', reason: 'routing', choices: [{ id: c.researcher, label: 'Researcher' }, { id: c.manager, label: 'Product Manager' }, { id: c.designer, label: 'Designer' }, { id: 'stop' }] })
    c.engine.answerQuestion(q!.id, c.manager)
    const [made] = (await c.project()).threads
    expect(made).toMatchObject({ title: 'Please look at our prices', task: { agent: { name: 'Product Manager' } } })
    expect((await c.b.get(`/api/threads/${made!.id}`)).json().task.instructions).toBe('Please look at\nour prices')
    expect(c.routings()[0]!.state).toBe('done')
  })

  it('once and then a good one needs no owner, and a file that is missing is no decision', async () => {
    const c = await company(plays({ coordinator: [call('read_file', { path: 'x' }), call('read_file', { path: 'y' }), { text: 'Hm.' }, finish('Nothing is there yet.')] }))
    c.engine.start()
    await c.say('What do we have?')
    await c.quiet()
    expect(c.store.all('select * from question')).toEqual([])
    expect((await c.chat()).at(-1)!.text).toBe('Nothing is there yet.')
  })

  it('can be left alone by the owner', async () => {
    const c = await company(() => ({ text: 'Hm.' }))
    c.engine.start()
    await c.say('Hello')
    await until('the owner is asked', () => c.engine.openQuestions().length === 1)
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'stop')
    expect(c.routings().map(r => r.state)).toEqual(['stopped'])
    expect((await c.project()).threads).toEqual([])
  })
})

/** Who thinks with what. The last one changes the format from one agent to the next, in the same project. */
const MIXES = ['the OpenAI format', 'the Anthropic format', 'one agent on each'] as const
async function services(mix: typeof MIXES[number], script: Script) {
  const answer: Script = (r, n) => { checkHistory(r.messages); return script(r, n) }
  const zai = await fakeZai(answer)
  const claude = await fakeAnthropic(answer)
  const provider = { provider: anthropicAt(claude.baseUrl), key: 'planted-claude-key', model: CLAUDE }
  return {
    zai, claude,
    options: mix === 'the Anthropic format' ? { zai, brain: provider } : { zai },
    choose(c: Company) {
      if (mix !== 'one agent on each') return
      c.store.write(() => c.models.choose(c.researcher, c.models.addProvider(provider.provider, provider.key, provider.model).modelId))
    },
    /** Each service got only what was meant for it, and never a request that it would turn down. */
    check() {
      const roles = (f: { requests: ModelRequest[] }) => [...new Set(f.requests.map(roleOf))].sort()
      expect([roles(zai), roles(claude), claude.wrong]).toEqual(mix === 'the OpenAI format' ? [['coordinator', 'manager', 'researcher'], [], []]
        : mix === 'the Anthropic format' ? [[], ['coordinator', 'manager', 'researcher'], []] : [['coordinator', 'manager'], ['researcher'], []])
    },
  }
}

describe.each(MIXES)('the whole story with %s', mix => {
  const STORY = plays({
    coordinator: turns([step(work('Researcher', 'Compare tools'))], [call('read_file', { path: 'docs/comparison.md' }), step(work('Product Manager', 'Write the brief', ['docs/comparison.md 1']))], [finish('The brief is ready.')]),
    researcher: [{ calls: [{ name: 'web_search', args: { query: 'landing page tools' } }, { name: 'list_files', args: {} }] }, call('web_read', { url: 'https://tools.example/list' }), call('write_file', { path: 'docs/comparison.md', content: 'See https://tools.example/list' }), call('hand_in')],
    manager: [call('read_file', { path: 'docs/comparison.md' }), call('ask_owner', { question: 'For whom?', choices: ['Everyone', 'Developers'] }), r => call('write_file', { path: 'docs/brief.md', content: r.messages.at(-1)!.content! }), call('hand_in')],
  })
  const found = [{ title: 'Tools', url: 'https://tools.example/list', content: 'A list of tools.' }]

  it('goes from a question to a brief', async () => {
    const s = await services(mix, STORY)
    const tavily = await fakeTavily(() => found)
    const web = await fakeWeb({ 'tools.example': page('<h1>Tools</h1><p>One and two.</p>') })
    const c = await openCompany({ ...s.options, tavily, web })
    open.add(c)
    s.choose(c)
    const b = await c.owner()
    const { projectId } = (await b.post('/api/projects', { requestId: 'request-1', name: 'Landing page', goal: 'More users' })).json()
    c.engine.start()
    await b.post(`/api/projects/${projectId}/posts`, { requestId: 'request-2', text: 'Compare tools and write a brief' })
    await until('the question', () => c.engine.openQuestions().length === 1)
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Developers')
    await until('the end', () => c.store.get(`select 1 from work_request where state='finished'`) !== undefined)
    const { posts } = (await b.get(`/api/projects/${projectId}/posts`)).json() as PostsAnswer
    expect(posts.map(p => p.finished?.files.map(f => [f.path, f.untrusted]) ?? null)).toEqual([null, null, [['docs/comparison.md', true]], null, [['docs/brief.md', true]], null])
    expect(web.requests.map(r => r.host + r.url)).toEqual(['tools.example/list'])
    const brief = (await b.get(`/api/files/${posts[4]!.finished!.files[0]!.versionId}`)).body
    expect(brief).toBe('The owner answered your question: Developers')
    s.check()
  })

  // In every run at another place: before and after the decision, in a search, after a page, between hand-in and the next run.
  it.each([
    ['the coordinator is called', { event: 'spend.reserved', agent: 'coordinator' }],
    ['its decision is saved but not done', { event: 'message.saved', agent: 'coordinator', data: { kind: 'model' } }],
    ['its decision is done', { event: 'effect.saved', agent: 'coordinator' }],
    ['the researcher searches', { event: 'web.started', agent: 'researcher' }],
    ['the researcher has read', { event: 'web.ended', agent: 'researcher', nth: 2 }],
    ['the researcher hands in', { event: 'task.state', agent: 'researcher', data: { to: 'done' } }],
    ['the manager writes', { event: 'file.saved', agent: 'product-manager' }],
  ] as [string, NonNullable<CompanyPlan['kill']>][])('ends the same when the server is killed while %s', async (_name, kill) => {
    const s = await services(mix, STORY)
    const tavily = await fakeTavily(() => found)
    const dir = tempDir()
    const run = async (plan: Partial<CompanyPlan>) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./support/company-worker.ts', import.meta.url)), dir, JSON.stringify({ zai: s.zai.baseUrl, tavily: tavily.url, ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''
      for (const s of [child.stdout, child.stderr]) s.on('data', d => { output += d })
      const [code, signal] = await once(child, 'close') as [number | null, string | null]
      return { code, signal, output }
    }
    const seed = await openCompany({ ...s.options, dir, tavily, account: false })
    s.choose(seed)
    const project = seed.engine.createProject('Landing page')
    await seed.close()

    const late = kill.agent === 'product-manager'
    const plan: Partial<CompanyPlan> = { post: { project, text: 'Compare tools and write a brief' } }
    if (late) expect((await run(plan)).code).toBe(0)
    const cut = await run(late ? { answer: 'Developers', kill } : { ...plan, kill })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    const rest = await run(late ? {} : plan)
    expect(rest.code, rest.output).toBe(0)
    if (!late) expect((await run({ answer: 'Developers' })).code).toBe(0)

    const db = peek(dir)
    try {
      expect(db.all('select title, state, routing from task order by rowid')).toEqual([
        { title: 'Read the project chat', state: 'done', routing: 1 }, { title: 'Compare tools', state: 'done', routing: 0 }, { title: 'Read the project chat', state: 'done', routing: 1 },
        { title: 'Write the brief', state: 'done', routing: 0 }, { title: 'Read the project chat', state: 'done', routing: 1 },
      ])
      expect(db.all('select f.path, v.version, v.untrusted from file_version v join file f on f.id=v.file_id order by v.rowid')).toEqual([{ path: 'docs/comparison.md', version: 1, untrusted: 1 }, { path: 'docs/brief.md', version: 1, untrusted: 1 }])
      expect(db.all(`select text from post where author='agent' order by rowid`)).toHaveLength(5)
      expect(db.one(`select count(*) from event where type like 'check.%'`)).toBe(0)
      expect(db.one(`select count(*) from spend where state='open'`)).toBe(0)
      s.check()
    } finally { db.close() }
  })
})
