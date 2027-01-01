// The handoffs of the coordinator with a server that is killed at the worst moments, and with a database from before.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { RequestsAnswer } from '../src/api-types.ts'
import { MIGRATIONS } from '../src/db/migrations.ts'
import { openDatabase } from '../src/db/open.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { openCompany } from './support/company.ts'
import type { CompanyPlan } from './support/company-worker.ts'
import { call, closeFakes, fakeZai, finish, plays, roleOf, step, turns, work, type ModelRequest, type Reply, type Script } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { anthropicAt, CLAUDE } from './support/models.ts'
import { peek, tempDir, until } from './support/setup.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const titleOf = (r: ModelRequest) => /^Your task: (.*)$/m.exec(r.messages[1]!.content!)?.[1] ?? ''

describe.each(['openai', 'anthropic'] as const)('a killed server (%s)', format => {
  type Kill = NonNullable<CompanyPlan['kill']>
  // Turns 1, 2 and 3: a step of two agents, a step of one, the end. Each kill leaves the same work behind.
  it.each([
    ['between the end of the last task and the turn', { event: 'request.step_ended' }],
    ['when one of the two tasks has ended', { event: 'task.state', agent: 'researcher', data: { to: 'done' } }],
    ['when the other one has ended', { event: 'task.state', agent: 'product-manager', data: { to: 'done' } }],
    ['when the turn is taken', { event: 'run.claimed', agent: 'coordinator', nth: 2 }],
    ['during the turn, in its first call', { event: 'spend.reserved', agent: 'coordinator', nth: 2 }],
    ['during the turn, after it read a file', { event: 'message.saved', agent: 'coordinator', data: { kind: 'tool' } }],
    ['when its decision is saved but not done', { event: 'message.saved', agent: 'coordinator', data: { kind: 'model' }, nth: 3 }],
    ['right after the first start_step', { event: 'request.decided' }],
    ['right after the second start_step', { event: 'request.decided', nth: 2 }],
    ['when both tasks of the step wait in the queue', { event: 'run.queued', nth: 3 }],
    ['when the request is finished', { event: 'request.state' }],
  ] as [string, Kill][])('%s: one turn for each step, and no handoff is lost or doubled', async (_name, kill) => {
    let handingIn = 0
    let go = (): void => {}
    const both = new Promise<void>(done => { go = done })
    const decide = plays({ coordinator: turns(
      [step(work('Researcher', 'facts'), work('Product Manager', 'wishes'))],
      [call('read_file', { path: 'docs/facts.md' }), step(work('Product Manager', 'brief', ['docs/facts.md 1', 'docs/wishes.md 1']))], [finish('The brief is ready.')]) })
    const script: Script = async r => {
      checkHistory(r.messages)
      if (roleOf(r) === 'coordinator') return decide(r)
      const title = titleOf(r)
      const saved = r.messages.some(m => m.role === 'tool' && m.content?.startsWith('Saved'))
      if (!saved) return call('write_file', { path: `docs/${title}.md`, content: title })
      // The two of the first step hand in at the same moment.
      if (title !== 'brief') { if (++handingIn === 2) go(); await both }
      return call('hand_in')
    }
    const service = format === 'openai' ? await fakeZai(script) : await fakeAnthropic(script)
    const dir = tempDir()
    const seed = await openCompany({ ...(format === 'openai' ? { zai: service } : { brain: { provider: anthropicAt(service.baseUrl), key: 'planted-claude-key', model: CLAUDE } }), dir, account: false })
    seed.engine.setLimits({ runMicros: 5_000_000 })
    const project = seed.engine.createProject('Landing page')
    await seed.close()

    const run = async (plan: Partial<CompanyPlan>) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./support/company-worker.ts', import.meta.url)), dir, JSON.stringify({ ...(format === 'openai' ? { zai: service.baseUrl } : {}), tavily: 'http://127.0.0.1:9/none', post: { project, text: 'Write a brief' }, ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''
      for (const out of [child.stdout, child.stderr]) out.on('data', d => { output += d })
      const [code, signal] = await once(child, 'close') as [number | null, string | null]
      return { code, signal, output }
    }
    const cut = await run({ kill })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    if (kill.event === 'request.step_ended') {
      // The end of the last task and the turn were saved together.
      const db = peek(dir)
      expect(db.all(`select t.state, s.read_by=t.id reads from task t, handoff s where t.routing=1 and t.state<>'done'`)).toEqual([{ state: 'queued', reads: 1 }])
      db.close()
    }
    for (let i = 0; i < 2; i++) {
      const rest = await run({})
      expect(rest.code, rest.output).toBe(0)
    }

    const db = peek(dir)
    try {
      expect(db.all('select title, state from task where routing=0 order by title')).toEqual(['brief', 'facts', 'wishes'].map(title => ({ title, state: 'done' })))
      expect(db.all('select state from task where routing=1')).toEqual(Array(3).fill({ state: 'done' }))
      expect(db.all('select nr, kind, ended_at is not null ended, read_by is not null and read_by<>turn_id read from handoff order by nr')).toEqual([
        { nr: 1, kind: 'step', ended: 1, read: 1 }, { nr: 2, kind: 'step', ended: 1, read: 1 }, { nr: 3, kind: 'finish', ended: 0, read: 0 }])
      expect(db.one('select count(distinct read_by) from handoff where kind=\'step\'')).toBe(2)
      expect(db.all('select f.path, v.version from file_version v join file f on f.id=v.file_id order by f.path')).toEqual(['brief', 'facts', 'wishes'].map(t => ({ path: `docs/${t}.md`, version: 1 })))
      expect(db.all(`select t.title, f.path from task_input i join task t on t.id=i.task_id join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id order by f.path`)).toEqual([{ title: 'brief', path: 'docs/facts.md' }, { title: 'brief', path: 'docs/wishes.md' }])
      expect(db.all('select state from work_request')).toEqual([{ state: 'finished' }])
      expect(db.one(`select count(*) from post where author='agent'`)).toBe(6)
      expect(db.one(`select count(*) from event where type like 'check.%'`)).toBe(0)
      expect(db.one(`select count(*) from spend where state='open'`)).toBe(0)
      if ('wrong' in service) expect(service.wrong).toEqual([])
    } finally { db.close() }
  })
})

describe('a database from before', () => {
  const OLD_PROMPT = readFileSync(new URL('./support/old-coordinator.md', import.meta.url), 'utf8').trim()
  /** Layout 6: one chain in work, one whose first thread was stopped, and one that is finished. */
  function before(prompt = OLD_PROMPT): string {
    const dir = tempDir()
    const db = openDatabase(join(dir, 'corpo.db'), MIGRATIONS.slice(0, 6))
    db.prepare(`insert into agent(id,name,prompt,model,max_output_tokens,created_at,about,builtin) values('co','Coordinator',?,'',8000,1,'x','coordinator')`).run(prompt)
    db.exec(`
      insert into project(id,name,goal,created_at) values('p','Landing page','',1),('q','Other','',1);
      insert into thread(id,project_id,title,created_at) values('chat','p','Project chat',1),('chat-q','q','Project chat',1);
      update project set chat_thread_id=case id when 'p' then 'chat' else 'chat-q' end;
      insert into agent(id,name,prompt,model,max_output_tokens,created_at,about,builtin) values('re','Researcher','You are the Researcher.','',32000,1,'x','researcher');`)
    const task = (id: string, project: string, state: string, openedBy: string | null) => {
      db.prepare('insert into thread(id,project_id,title,created_at,hidden) values(?,?,?,2,?)').run(`h-${id}`, project, id, openedBy ? 0 : 1)
      db.prepare(`insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,routing,opened_by) values(?,?,?,?,?,'x',?,1800000,1000000,1000000,2,3,?,?)`)
        .run(id, project, `h-${id}`, openedBy ? 're' : 'co', id, state, openedBy ? 0 : 1, openedBy)
    }
    task('turn-1', 'p', 'done', null)
    db.exec(`insert into post(id,thread_id,author,text,created_at,task_id) values('said','chat','owner','Make a brief',2,'turn-1')`)
    task('one', 'p', 'queued', 'turn-1')
    task('two', 'p', 'waiting', 'turn-1')
    task('three', 'p', 'waiting', 'turn-1')
    db.exec(`insert into run(id,task_id,state,queued_at) values('r1','one','queued',3); insert into task_input(task_id,from_task_id) values('two','one'),('three','two'),('three','one');`)
    task('turn-2', 'q', 'done', null)
    task('gone', 'q', 'stopped', 'turn-2')
    task('blocked', 'q', 'waiting', 'turn-2')
    task('blocked-too', 'q', 'waiting', 'turn-2')
    db.exec(`insert into task_input(task_id,from_task_id) values('blocked','gone'),('blocked-too','blocked')`)
    db.close()
    return dir
  }

  it('lets a waiting chain go on as it was planned, and gives the coordinator one turn at its end', async () => {
    const dir = before()
    const decide = plays({ coordinator: [finish('The old work is ready.')] })
    // All three write the same file, as the threads of a chain could.
    const zai = await fakeZai((r): Reply | Promise<Reply> => {
      checkHistory(r.messages)
      return roleOf(r) === 'coordinator' ? decide(r) : r.messages.some(m => m.role === 'tool') ? call('hand_in') : call('write_file', { path: 'docs/x.md', content: titleOf(r) })
    })
    const c = await openCompany({ dir, zai })
    open.add(c)
    expect([c.store.db.pragma('user_version', { simple: true }), c.store.db.pragma('foreign_key_check')]).toEqual([14, []])
    expect(c.store.all('select id, state from work_request order by id')).toEqual([{ id: 'old-turn-1', state: 'open' }, { id: 'old-turn-2', state: 'finished' }])
    c.engine.start()
    await until('the request is finished', () => c.store.get(`select 1 from work_request where id='old-turn-1' and state='finished'`) !== undefined)
    expect(c.store.all('select id, state from task where routing=0 order by rowid')).toEqual([
      { id: 'one', state: 'done' }, { id: 'two', state: 'done' }, { id: 'three', state: 'done' }, { id: 'gone', state: 'stopped' }, { id: 'blocked', state: 'stopped' }, { id: 'blocked-too', state: 'stopped' }])
    expect(c.store.all(`select v.version, v.task_id t from file_version v order by v.version`)).toEqual([{ version: 1, t: 'one' }, { version: 2, t: 'two' }, { version: 3, t: 'three' }])
    expect(c.store.all(`select i.task_id t, v.version from task_input i join file_version v on v.id=i.file_version_id order by i.task_id, v.version`)).toEqual([{ t: 'three', version: 1 }, { t: 'three', version: 2 }, { t: 'two', version: 1 }])
    const asked = zai.requests.filter(r => roleOf(r) === 'coordinator')
    expect(asked).toHaveLength(1)
    expect(asked[0]!.messages[1]!.content).toContain('The open request, in the words of the owner:\n- "Make a brief"')
    const { requests } = (await (await c.owner()).get('/api/projects/p/requests')).json() as RequestsAnswer
    expect(requests).toMatchObject([{ state: 'finished', decisions: [{ kind: 'step', text: 'Started before Corpo kept the reasons.', postId: null, tasks: [{ title: 'one' }, { title: 'two' }, { title: 'three' }] }, { kind: 'finish' }] }])
    expect(c.store.all(`select 1 from event where type like 'check.%'`)).toEqual([])
  })

  it('tells the coordinator when the owner stops a thread that others wait for', async () => {
    const decide = plays({ coordinator: [finish('Stopped, as you wanted.')] })
    const zai = await fakeZai((r): Reply | Promise<Reply> => roleOf(r) === 'coordinator' ? decide(r) : new Promise<Reply>(() => {}))
    const c = await openCompany({ dir: before(), zai })
    open.add(c)
    c.engine.start()
    await until('it works', () => c.store.get(`select 1 from task where id='one' and state='working'`) !== undefined)
    c.engine.stopTask('one')
    await until('the request is finished', () => c.store.get(`select 1 from work_request where id='old-turn-1' and state='finished'`) !== undefined)
    expect(c.store.all(`select state from task where opened_by='turn-1'`)).toEqual(Array(3).fill({ state: 'stopped' }))
    expect(c.store.get(`select count(*) n from task where routing=1 and project_id='p'`)).toEqual({ n: 2 })
  })

  it('gets the new instructions of the coordinator only when the owner never changed them', async () => {
    const NOW = readFileSync(new URL('../src/agents/coordinator.md', import.meta.url), 'utf8').trim()
    for (const [prompt, expected] of [[OLD_PROMPT, NOW], [`${OLD_PROMPT}\n\nBe friendly.`, `${OLD_PROMPT}\n\nBe friendly.`]] as const) {
      const c = await openCompany({ dir: before(prompt), zai: await fakeZai(() => finish()) })
      open.add(c)
      expect(c.store.get<{ prompt: string }>(`select prompt from agent where id='co'`)!.prompt).toBe(expected)
    }
  })
})
