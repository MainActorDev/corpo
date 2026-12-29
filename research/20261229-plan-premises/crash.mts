// A model of the recovery seam, not the product: Steward's real runLoop, a scripted model, one SQLite file.
// node --import tsx crash.ts worker <db> <killPoint> <mutation>   runs work until idle, or kills itself at killPoint
// node --import tsx crash.ts all                                  every kill point, then every mutation
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { runLoop } = await import(`${process.env.STEWARD_SRC}/index.ts`)
const [mode, dbPath, killAt = '', mutation = ''] = process.argv.slice(2)
const KILLS = ['model', 'tool-before', 'tool-after-effect', 'handin-after-commit', 'next-claimed', 'next-model']

function open(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`pragma journal_mode=wal; pragma synchronous=full;
    create table if not exists task(id text primary key, agent text, state text, next text, inputs text default '[]');
    create table if not exists run(id text primary key, task text, state text, boot text, attempts int default 0);
    create table if not exists message(run text, n int, body text, primary key(run,n));
    create table if not exists effect(run text, call text, result text, primary key(run,call));
    create table if not exists file(path text, version int, body text, run text, primary key(path,version));`)
  return db
}
type Db = ReturnType<typeof open>
const tx = (db: Db, f: () => void) => { db.exec('begin immediate'); try { f(); db.exec('commit') } catch (e) { db.exec('rollback'); throw e } }

function seed(db: Db) {
  tx(db, () => {
    db.exec(`insert into task(id,agent,state,next) values('compare','researcher','queued','brief'),('brief','pm','waiting',null)`)
    db.prepare(`insert into run(id,task,state) values(?,?, 'queued')`).run('r-compare', 'compare')
  })
}

async function worker(db: Db) {
  const boot = randomUUID()
  let once = killAt
  const die = (at: string, task: string) => { if (once === at && (at.startsWith('next') ? task === 'brief' : task === 'compare')) process.kill(process.pid, 'SIGKILL') }
  // Work owned by a server process that is gone goes back in the queue. Three starts at most, then a person is asked.
  if (mutation !== 'no-recovery')
    db.prepare(`update run set state=case when attempts>=3 then 'needs-you' else 'queued' end where state='running' and boot<>?`).run(boot)
  for (;;) {
    const run = db.prepare(`select * from run where state='queued' order by rowid limit 1`).get() as any
    if (!run) return
    db.prepare(`update run set state='running', boot=?, attempts=attempts+1 where id=? and state='queued'`).run(boot, run.id)
    const task = db.prepare('select * from task where id=?').get(run.task) as any
    die('next-claimed', task.id)
    const saved = (db.prepare('select body from message where run=? order by n').all(run.id) as any[]).map(r => JSON.parse(r.body))
    // A tool call without a saved result: answer it from the effect record, or say that it was cut.
    const answered = new Set(saved.filter(m => m.role === 'tool').map(m => m.tool_call_id))
    let n = saved.length
    const save = (m: any) => db.prepare('insert into message values(?,?,?)').run(run.id, n++, JSON.stringify(m))
    if (mutation !== 'no-repair')
      for (const c of saved.flatMap(m => m.tool_calls ?? []).filter(c => !answered.has(c.id))) {
        const done = db.prepare('select result from effect where run=? and call=?').get(run.id, c.id) as any
        const m = { role: 'tool', tool_call_id: c.id, content: done?.result ?? 'error: the server restarted before this ran. Call it again if you still need it.' }
        saved.push(m); save(m)
      }
    const stop = new AbortController()
    let handedIn = false
    const effect = (call: string, f: () => string) => {
      const before = db.prepare('select result from effect where run=? and call=?').get(run.id, call) as any
      if (before) return before.result
      let out = ''
      tx(db, () => { out = f(); db.prepare('insert into effect values(?,?,?)').run(run.id, call, out) })
      return out
    }
    let current = ''
    const write = (path: string, body: string) => {
      const v = ((db.prepare('select max(version) v from file where path=?').get(path) as any).v ?? 0) + 1
      db.prepare('insert into file values(?,?,?,?)').run(path, v, body, run.id)
      return `${path} version ${v}`
    }
    const tools = [
      { name: 'write_file', description: '', parameters: {}, async execute(a: any) { die('tool-before', task.id); const r = mutation === 'no-effect-record' ? write(a.path, a.body) : effect(current, () => write(a.path, a.body)); die('tool-after-effect', task.id); return r } },
      { name: 'hand_in', description: '', parameters: {}, async execute() {
        const finish = () => { db.prepare(`update task set state='done' where id=?`).run(task.id); db.prepare(`update run set state='done' where id=?`).run(run.id) }
        const pass = () => {
          if (!task.next) return
          const files = db.prepare('select path, max(version) version from file where run=? group by path').all(run.id)
          db.prepare(`update task set state='queued', inputs=? where id=? and state='waiting'`).run(JSON.stringify(files), task.next)
          db.prepare(`insert into run(id,task,state) values(?,?,'queued')`).run(`r-${task.next}`, task.next)
        }
        if (mutation === 'split-handoff') { finish(); die('handin-after-commit', task.id); pass() }
        else tx(db, () => { finish(); pass() })
        die('handin-after-commit', task.id); handedIn = true; stop.abort(); return 'handed in'
      } },
    ]
    // The scripted model. Like a real API it refuses a history with an unanswered tool call.
    const provider = { async complete(messages: any[]) {
      die(task.id === 'brief' ? 'next-model' : 'model', task.id)
      const got = new Set(messages.filter(m => m.role === 'tool').map(m => m.tool_call_id))
      for (const c of messages.flatMap(m => m.tool_calls ?? [])) if (!got.has(c.id)) throw new Error('400: tool call without a result')
      const wrote = messages.some(m => m.role === 'tool' && /version \d/.test(m.content))
      const say = (name: string, args: object) => ({ message: { role: 'assistant', content: null, tool_calls: [{ id: `c${messages.length}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finishReason: 'tool_calls', usage: { promptTokens: 10, completionTokens: 5 } })
      if (task.id === 'brief' && JSON.parse(task.inputs)[0]?.path !== 'docs/comparison.md') throw new Error('brief started without its input')
      return wrote ? say('hand_in', {}) : say('write_file', { path: task.id === 'compare' ? 'docs/comparison.md' : 'docs/brief.md', body: 'text' })
    } }
    const first = saved.length === 0
    try {
      await runLoop('system', first ? 'Do the task.' : 'The server restarted. Continue from where you were.', {
        provider, tools, history: saved, signal: stop.signal, budget: { maxHops: 20 },
        onMessage: (m: any) => { if (!handedIn) save(m) },
        onTool: (e: any) => { if (e.phase === 'call') current = e.invocationId },
      })
    } catch (e: any) {
      if (!handedIn) { db.prepare(`update run set state='failed' where id=?`).run(run.id); console.log('run failed:', e.message) }
    }
  }
}

function check(db: Db) {
  const q = (s: string) => (db.prepare(s).get() as any).c
  const bad: string[] = []
  if (q(`select count(*) c from task where state='done'`) !== 2) bad.push('work not finished: ' + JSON.stringify(db.prepare('select id,state from task').all()))
  if (q('select count(*) c from run') !== 2) bad.push('runs ' + q('select count(*) c from run'))
  if (q('select count(*) c from file') !== 2) bad.push('file versions ' + q('select count(*) c from file'))
  if (q(`select count(*) c from run where state in ('running','queued')`)) bad.push('a run still says running or queued with no process')
  return bad
}

if (mode === 'worker') { await worker(open(dbPath!)); process.exit(0) }
const child = (db: string, kill: string, mut: string) => spawnSync(process.execPath, [...process.execArgv, process.argv[1]!, 'worker', db, kill, mut], { encoding: 'utf8', env: process.env })
function round(kill: string, mut: string) {
  const path = join(mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'crash-')), 'app.db')
  const db = open(path); seed(db)
  const one = child(path, kill, mut)
  if (kill && one.signal !== 'SIGKILL') return ['the kill point was never reached']
  if (kill) child(path, '', mut)
  return check(db)
}
let failed = 0
console.log('With every safeguard')
for (const k of ['', ...KILLS]) { const bad = round(k, ''); failed += +!!bad.length; console.log(bad.length ? 'FAIL' : 'ok  ', k || 'no crash', bad.join('; ')) }
console.log('One safeguard removed: each must fail at least once')
for (const m of ['no-recovery', 'no-repair', 'no-effect-record', 'split-handoff']) {
  const hits = KILLS.map(k => [k, round(k, m)] as const).filter(([, b]) => b.length)
  failed += +!hits.length; console.log(hits.length ? 'caught' : 'MISSED', m, '->', hits.map(([k, b]) => `${k}: ${b[0]}`).join(' | '))
}
console.log(failed ? `${failed} problems` : 'all as expected'); process.exit(failed ? 1 : 0)
