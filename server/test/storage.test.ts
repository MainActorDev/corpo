import { mkdtempSync, readdirSync, statSync, symlinkSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeFirstAgents } from '../src/agents/first.ts'
import { MIGRATIONS } from '../src/db/migrations.ts'
import { AlreadyRunningError, lockDatabase, openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { openEngine, type Engine } from '../src/engine/engine.ts'
import { inputUpperBound } from '../src/engine/limits.ts'
import { claimRun } from '../src/engine/queue.ts'
import { setTaskState } from '../src/engine/state.ts'
import { openFileStore, projectPath } from '../src/files.ts'
import { fixed } from './support/models.ts'
import { PRICE, standIn } from './support/model.ts'
import { seedChain, stateOf, tempDir, until } from './support/setup.ts'

const HOUR = 3600_000
const engineIn = (dir: string, now?: () => number): Engine =>
  openEngine({ dataDir: dir, modelFor: () => fixed(standIn()), ...(now ? { now } : {}) })

describe('database', () => {
  it('uses the safe settings and refuses a database from a newer version', () => {
    const path = join(tempDir(), 'x.db')
    const db = openDatabase(path)
    expect([db.pragma('journal_mode', { simple: true }), db.pragma('synchronous', { simple: true }), db.pragma('foreign_keys', { simple: true }), db.pragma('busy_timeout', { simple: true })])
      .toEqual(['wal', 2, 1, 5000])
    db.pragma('user_version = 99')
    db.close()
    expect(() => openDatabase(path)).toThrow('Start the newer version')
  })

  it('applies only the new migrations, and none when one fails', () => {
    const path = join(tempDir(), 'x.db')
    openDatabase(path, ['create table a(x)']).close()
    expect(() => openDatabase(path, ['create table a(x)', 'create table b(x)', 'nonsense'])).toThrow()
    const db = openDatabase(path, ['create table a(x)', 'create table c(x)'])
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(db.prepare(`select name from sqlite_master where type='table'`).pluck().all()).toEqual(['a', 'c'])
    db.close()
  })

  it('gives a project from the first layout its chat', () => {
    const path = join(tempDir(), 'x.db')
    const old = openDatabase(path, MIGRATIONS.slice(0, 1))
    old.exec(`insert into project(id,name,created_at) values('p1','One',5),('p2','Two',6); insert into thread(id,project_id,title,created_at) values('t','p1','Work',7)`)
    old.close()
    const db = openDatabase(path)
    expect(db.prepare('select p.name, t.id, t.title, t.project_id, t.created_at from project p join thread t on t.id=p.chat_thread_id order by p.id').all()).toEqual([
      { name: 'One', id: 'chat-p1', title: 'Project chat', project_id: 'p1', created_at: 5 },
      { name: 'Two', id: 'chat-p2', title: 'Project chat', project_id: 'p2', created_at: 6 },
    ])
    db.close()
  })

  it('opens a database from stage 2 with a project in work, and goes on', async () => {
    const dir = tempDir()
    const old = openDatabase(join(dir, 'corpo.db'), MIGRATIONS.slice(0, 2))
    const opening = JSON.stringify({ role: 'user', content: 'Your task: compare\n\nSCRIPT write:docs/comparison.md hand_in' })
    old.exec(`
      insert into project(id,name,created_at) values('p','Landing page',1);
      insert into thread(id,project_id,title,created_at) values('chat','p','Project chat',1),('h1','p','compare',2),('h2','p','brief',3);
      update project set chat_thread_id='chat';
      insert into agent(id,name,prompt,model,max_output_tokens,created_at) values('a','Researcher','My own prompt.','stand-in',1000,1);
      insert into setting(key,value) values('limits','{"runMs":1800000,"runTokens":1000000,"runMicros":2000000,"dayMicros":5000000,"timeZone":"Asia/Jakarta"}');
      insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at) values
        ('t1','p','h1','a','compare','SCRIPT write:docs/comparison.md hand_in','working',1800000,1000000,1000000,2,2),
        ('t2','p','h2','a','brief','SCRIPT read:docs/comparison.md write:docs/brief.md hand_in','waiting',1800000,1000000,1000000,3,3);
      insert into task_input(task_id,from_task_id) values('t2','t1');
      insert into run(id,task_id,state,boot_id,claims,stalled_starts,marked_at,queued_at,started_at) values('r1','t1','working','gone',1,1,5,4,5);
      insert into message(task_id,seq,run_id,kind,body,created_at) values('t1',1,'r1','opening','${opening}',5);
      insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,created_at) values('r1','t1','stand-in','2026-12-29','open',5000,3000,5000,6);
      insert into post(id,thread_id,author,text,created_at) values('old','chat','owner','Hello from before',4);`)
    old.close()

    const engine = engineIn(dir)
    makeFirstAgents(engine.store, 'stand-in')
    engine.start()
    await until('the brief is done', () => stateOf(engine, 't2') === 'done')
    expect(engine.store.all('select f.path, v.version, v.untrusted from file_version v join file f on f.id=v.file_id order by v.rowid')).toEqual([{ path: 'docs/comparison.md', version: 1, untrusted: 0 }, { path: 'docs/brief.md', version: 1, untrusted: 0 }])
    expect(engine.store.get('select state, micros from spend')).toEqual({ state: 'kept', micros: 5000 })
    expect(engine.limits()).toMatchObject({ runMicros: 2_000_000, atOnce: 4, timeZone: 'Asia/Jakarta' })
    // The agent from before is taken as it is. An old post, which nobody was going to read, is not read now.
    expect(engine.store.all('select name, prompt, builtin from agent where id=?', 'a')).toEqual([{ name: 'Researcher', prompt: 'My own prompt.', builtin: 'researcher' }])
    expect(engine.store.all('select 1 from task where routing=1')).toEqual([])
    await engine.close()
  })

  it('has one owner, also when it is reached through a link', () => {
    const dir = tempDir()
    const unlock = lockDatabase(join(dir, 'corpo.db'))
    const link = join(tempDir(), 'link')
    symlinkSync(dir, link)
    expect(() => lockDatabase(join(dir, 'corpo.db'))).toThrow(AlreadyRunningError)
    expect(() => lockDatabase(join(link, 'corpo.db'))).toThrow(AlreadyRunningError)
    unlock()
    lockDatabase(join(link, 'corpo.db'))()
  })

  it('gives a run to one of two claims, even without the lock', async () => {
    const dir = tempDir()
    const engine = engineIn(dir)
    seedChain(engine)
    const id = engine.store.get<{ id: string }>('select id from run')!.id
    const second = new Store(openDatabase(join(dir, 'corpo.db')), Date.now)
    // Both saw the run in the queue before either claimed it.
    expect(engine.store.write(() => claimRun(engine.store, id, 'one'))).toMatchObject({ bootId: 'one', number: 1 })
    expect(second.write(() => claimRun(second, id, 'two'))).toBeUndefined()
    expect(second.get('select boot_id, claims from run')).toEqual({ boot_id: 'one', claims: 1 })
    second.db.close()
    await engine.close()
  })
})

describe('task states', () => {
  it('allows only the listed changes, and "working" only from the runner', async () => {
    const engine = engineIn(tempDir())
    const { compare, brief } = seedChain(engine)
    const set = (id: string, to: Parameters<typeof setTaskState>[2], by: Parameters<typeof setTaskState>[3]) => engine.store.write(() => setTaskState(engine.store, id, to, by))
    expect(() => set(brief.taskId, 'done', 'engine')).toThrow('from waiting to done')
    expect(() => set(compare.taskId, 'working', 'owner')).toThrow('Only the runner')
    const events = engine.eventsSince(0).length
    set(compare.taskId, 'stopped', 'owner')
    expect(engine.eventsSince(0).slice(events)).toMatchObject([{ type: 'task.state', taskId: compare.taskId, data: { from: 'queued', to: 'stopped' } }])
    expect(() => set(compare.taskId, 'queued', 'owner')).toThrow('from stopped to queued')
    await engine.close()
  })

  it('sends events only for what was saved, and never the text of a message', async () => {
    const engine = engineIn(tempDir())
    const seen: number[] = []
    engine.subscribe(e => seen.push(e.id))
    expect(() => engine.store.write(() => { engine.store.event('x', {}); throw new Error('no') })).toThrow('no')
    expect(seen).toEqual([])
    const { compare, brief } = seedChain(engine)
    engine.sendOwnerMessage(compare.threadId, 'private words')
    engine.start()
    await until('all done', () => stateOf(engine, brief.taskId) === 'done')
    expect(seen).toEqual(engine.eventsSince(0).map(e => e.id))
    expect(JSON.stringify(engine.eventsSince(0))).not.toMatch(/private words|Text of|comparison\.md|SCRIPT/)
    await engine.close()
  })
})

describe('files', () => {
  it.each([
    ['docs/a.md', 'docs/a.md'], ['./docs//a.md', 'docs/a.md'], ['a/./b/', 'a/b'], ['a\\b.md', 'a/b.md'], ['..a/b', '..a/b'],
    ['cafe\u0301.md', 'caf\u00e9.md'], ['x'.repeat(300), 'x'.repeat(300)],
  ])('accepts %s', (input, path) => { expect(projectPath(input)).toEqual({ path }) })

  it.each(['/a', '\\a', 'C:\\a', 'c:a', '..', 'a/..', 'a/../b', 'a\\..\\b', 'a\0b', '', '.', '/', 'x'.repeat(301)])('refuses %j', input => {
    expect(projectPath(input)).toHaveProperty('refused')
  })

  it('cleans up unknown content, but nothing younger than an hour', () => {
    const dir = mkdtempSync(join(tempDir(), 'files-'))
    let now = Date.now()
    const files = openFileStore(dir, () => now)
    const known = files.put(Buffer.from('known'))
    const old = files.put(Buffer.from('old'))
    const again = files.put(Buffer.from('saved again'))
    utimesSync(join(dir, again), 0, 0)
    now += HOUR - 1000
    expect(files.cleanUp(sha => sha === known)).toBe(1)
    files.put(Buffer.from('saved again'))
    now += 2000
    expect(files.cleanUp(sha => sha === known)).toBe(1)
    expect(readdirSync(dir).sort()).toEqual([known, again].sort())
    expect(files.get(known).toString()).toBe('known')
    expect(readdirSync(dir)).not.toContain(old)
    expect(statSync(join(dir, known)).size).toBe(5)
  })
})

describe('the minute check', () => {
  /** Changes the database behind the engine's back, as a bug would. */
  async function setup() {
    let time = Date.now()
    const engine = engineIn(tempDir(), () => time)
    const tasks = seedChain(engine, undefined, 'write:docs/brief.md hand_in')
    const events = (type: string) => engine.eventsSince(0).filter(e => e.type === type).length
    const sql = (text: string, ...args: string[]) => engine.store.write(() => { engine.store.run(text, ...args) })
    return { engine, ...tasks, events, sql, later: (ms: number) => { time += ms } }
  }

  it.each([[59_000, 0], [61_000, 1]])('starts a queued run that nobody claimed for %i ms, with %i events', async (age, expected) => {
    const { engine, brief, events, sql, later } = await setup()
    sql(`update run set state='stopped'`)
    engine.start()
    sql(`update run set state='queued'`)
    later(age)
    engine.check()
    engine.check()
    await until('done', () => stateOf(engine, brief.taskId) === 'done')
    expect(events('check.queued_run')).toBe(expected)
    await engine.close()
  })

  it('queues a waiting task whose inputs are done', async () => {
    const { engine, compare, brief, events, sql } = await setup()
    sql(`delete from run`)
    sql(`update task set state='done' where id=?`, compare.taskId)
    engine.start()
    engine.check()
    engine.check()
    await until('done', () => stateOf(engine, brief.taskId) === 'done')
    engine.check()
    expect(events('check.waiting_task')).toBe(1)
    await engine.close()
  })

  it('puts a run without a process back in the queue', async () => {
    const { engine, compare, brief, events, sql } = await setup()
    sql(`update run set state='stopped'`)
    engine.start()
    sql(`update run set state='working', boot_id='gone', claims=1`)
    sql(`update task set state='working' where id=?`, compare.taskId)
    engine.check()
    engine.check()
    await until('done', () => stateOf(engine, brief.taskId) === 'done')
    expect(events('check.lost_run')).toBe(1)
    await engine.close()
  })

  it('reports a question older than a day once', async () => {
    let time = Date.now()
    const engine = engineIn(tempDir(), () => time)
    seedChain(engine, 'ask hand_in')
    const events = () => engine.eventsSince(0).filter(e => e.type === 'check.old_question').length
    engine.start()
    await until('asked', () => engine.openQuestions().length === 1)
    engine.check()
    expect(events()).toBe(0)
    time += 24 * HOUR
    engine.check()
    engine.check()
    expect(events()).toBe(1)
    await engine.close()
  })
})

describe('the upper bound of the input', () => {
  it('is never below the bytes of the text, for any script', () => {
    for (const text of ['plain', 'é'.repeat(50), '漢字'.repeat(50), '👩‍👩‍👧'.repeat(20), '\n\t"\\'.repeat(30)]) {
      expect(inputUpperBound('m', [{ role: 'user', content: text }], [], { max_tokens: 1 })).toBeGreaterThan(Buffer.byteLength(text))
    }
  })
})

it('asks again whether a model reads pictures when the old test said no, and keeps a yes', () => {
  const path = join(tempDir(), 'corpo.db')
  const old = openDatabase(path, MIGRATIONS.slice(0, 7))
  old.exec(`insert into provider(id,name,format,address,key_header,created_at) values('p','x','openai','https://x.test/v1','bearer',1);
    insert into model(id,provider_id,model,name,context_tokens,max_output_tokens,created_at,images) values('no','p','a','a',1000,1000,1,0),('yes','p','b','b',1000,1000,1,1)`)
  old.close()
  const db = openDatabase(path)
  expect(db.prepare('select id, images, images_test from model order by id').all()).toEqual([{ id: 'no', images: null, images_test: null }, { id: 'yes', images: 1, images_test: null }])
  db.close()
})
