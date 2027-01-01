// The real programs, started as the owner starts them.
import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { demoPage } from '../demo/camera.ts'
import { failsFor } from '../demo/provider.ts'
import { brief, COMPARISON } from '../demo/texts.ts'
import { newAuthenticatorKey, openAccountVault, saveAccount } from '../src/accounts/account.ts'
import { codeAt, timeStep } from '../src/accounts/codes.ts'
import type { ModelsAnswer, PageLinkAnswer, PostAnswer, ProjectAnswer, ProjectsAnswer, QuestionsAnswer, RequestsAnswer, SkillsAnswer, ThreadAnswer } from '../src/api-types.ts'
import { openEngine } from '../src/engine/engine.ts'
import { problemOfFailure } from '../src/engine/failures.ts'
import { SHOWN_MARK } from '../src/pages/address.ts'
import { standIn } from './support/model.ts'
import { NO_MODEL } from './support/models.ts'
import { seedChain, tempDir, until } from './support/setup.ts'
import { NAME, PASSWORD } from './support/web.ts'

const SERVER = fileURLToPath(new URL('../', import.meta.url))
const children = new Set<ChildProcess>()
afterEach(() => { for (const c of children) c.kill('SIGKILL') })

const freePort = () => new Promise<number>(resolve => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as AddressInfo
    probe.close(() => resolve(port))
  })
})

function run(args: string[], env: Record<string, string>) {
  const child = spawn(process.execPath, args, { cwd: SERVER, stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, ...env } })
  children.add(child)
  const p = {
    child, output: '',
    exit: new Promise<{ code: number | null; signal: string | null }>(resolve => {
      child.on('close', (code, signal) => {
        children.delete(child)
        resolve({ code, signal })
      })
    }),
    ended: false,
  }
  void p.exit.then(() => { p.ended = true })
  for (const out of [child.stdout, child.stderr]) out.on('data', d => { p.output += d })
  child.stdin.on('error', () => {})
  return p
}

async function serve(program: string, env: Record<string, string>) {
  const port = await freePort()
  const p = run([program], { PORT: String(port), CORPO_PAGES_PORT: String(await freePort()), ...env })
  await until('the server answers', () => p.ended || p.output.includes(`Open http://127.0.0.1:${port}`))
  if (p.ended) throw new Error(`The server did not start: ${p.output}`)
  return Object.assign(p, { port })
}
const startDemo = (dir: string, pace = 0.05) => serve('demo/main.ts', { CORPO_DEMO_DIR: dir, CORPO_DEMO_PACE: String(pace) })

/** An account in this folder, made without the command. Returns its backup codes. */
async function withAccount(dir: string): Promise<string[]> {
  const engine = openEngine({ dataDir: dir, modelFor: () => NO_MODEL })
  const codes = await saveAccount(engine.store, openAccountVault(engine.store, join(dir, 'master.key')), { name: NAME, password: PASSWORD, key: newAuthenticatorKey(), usedStep: 0 })
  await engine.close()
  return codes
}

async function client(port: number, code: string) {
  const origin = `http://127.0.0.1:${port}`
  const post = (url: string, body: object, cookie = '') => fetch(origin + url, { method: 'POST', body: JSON.stringify(body), headers: { origin, cookie, 'content-type': 'application/json' } })
  const res = await post('/api/sign-in', { password: PASSWORD, code })
  expect(res.status).toBe(200)
  const cookie = res.headers.getSetCookie()[0]!.split(';')[0]!
  return {
    open: (url: string) => fetch(origin + url, { headers: { cookie } }),
    status: async (url: string) => (await fetch(origin + url, { headers: { cookie } })).status,
    get: async <T>(url: string) => await (await fetch(origin + url, { headers: { cookie } })).json() as T,
    post: async <T>(url: string, body: object) => await (await post(url, body, cookie)).json() as T,
  }
}

function peek(dir: string) {
  const db = new Database(join(dir, 'corpo.db'), { readonly: true, timeout: 5000 })
  try {
    return {
      tasks: db.prepare('select state from task order by rowid').pluck().all(),
      files: db.prepare('select f.path, v.version from file_version v join file f on f.id=v.file_id order by v.rowid').all() as { path: string; version: number }[],
      calls: db.prepare('select count(*) from spend').pluck().get() as number,
      open: db.prepare(`select count(*) from question where closed_at is null`).pluck().get() as number,
      reasons: db.prepare('select reason from question').pluck().all(),
      sessions: db.prepare('select count(*) from session').pluck().get() as number,
    }
  } finally { db.close() }
}

async function finishDemo(dir: string, port: number, code: string): Promise<void> {
  const owner = await client(port, code)
  await until('the question is asked', () => peek(dir).open === 1)
  const { questions: [q] } = await owner.get<QuestionsAnswer>('/api/questions')
  expect(q).toMatchObject({ projectName: 'Landing page', agent: { name: 'Product Manager' }, text: 'Who should the landing page speak to first?' })
  expect(await owner.post(`/api/questions/${q!.id}/answer`, { requestId: 'request-1', answer: 'Developers' })).toMatchObject({ answered: true })
  await until('the Designer asks to pick', () => peek(dir).reasons.includes('decision'))
  const { questions: [d] } = await owner.get<QuestionsAnswer>('/api/questions')
  expect(d!.decision).toMatchObject({ looked: true, directions: [{ letter: 'A', pictures: [{ view: 'laptop' }, { view: 'phone' }] }, { letter: 'B' }] })
  // The page itself comes from the other address.
  const { url } = await owner.get<PageLinkAnswer>(`/api/pages/${d!.decision!.directions[1].versionId}`)
  expect(new URL(url).port).not.toBe(String(port))
  expect(await (await fetch(url)).text()).toBe(demoPage('B') + SHOWN_MARK)
  expect(await owner.post(`/api/decisions/${d!.id}/answer`, { requestId: 'request-2', pick: 'B' })).toMatchObject({ answered: true })
  await until('the project is done', () => peek(dir).tasks.every(state => state === 'done'))

  const { projects } = await owner.get<ProjectsAnswer>('/api/projects')
  expect(projects.map(p => p.name)).toEqual(['Landing page'])
  const { threads } = await owner.get<ProjectAnswer>(`/api/projects/${projects[0]!.id}`)
  const [compare, write] = await Promise.all(threads.map(t => owner.get<ThreadAnswer>(`/api/threads/${t.id}`)))
  expect(peek(dir).files.map(f => [f.path, f.version])).toEqual([['docs/comparison.md', 1], ['docs/brief.md', 1], ['design/direction-a.html', 1], ['design/direction-b.html', 1]])
  expect(compare!.steps.some(s => s.tool === 'read_file' && s.target === 'docs/notes.md' && s.state === 'failed')).toBe(true)
  expect(compare!.steps.at(-1)).toMatchObject({ kind: 'result', target: 'docs/comparison.md version 1' })
  expect(write!.inputs.map(i => i.versionId)).toEqual(compare!.files.map(f => f.versionId))
  const text = async (thread: ThreadAnswer) => (await owner.open(`/api/files/${thread.files[0]!.versionId}`)).text()
  expect([await text(compare!), await text(write!)]).toEqual([COMPARISON, brief('Developers')])
}

describe('the server', () => {
  it('stops cleanly during a run, also with a live stream open, and goes on after a restart', async () => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const first = await startDemo(dir, 0.3)
    const owner = await client(first.port, codes[0]!)
    const stream = await owner.open('/api/live')
    expect(stream.status).toBe(200)
    await until('the agent works', () => peek(dir).calls >= 2)
    first.child.kill('SIGTERM')
    expect(await first.exit, first.output).toEqual({ code: 0, signal: null })
    // The server ended the stream itself: reading it to its end does not fail.
    expect(await stream.text()).toMatch(/^retry: 2000\n/)
    expect(peek(dir).tasks).toEqual(['queued', 'waiting', 'waiting'])

    const second = await startDemo(dir)
    await finishDemo(dir, second.port, codes[1]!)
    second.child.kill('SIGINT')
    expect((await second.exit).code).toBe(0)
  })

  it.each([1, 3, 4, 7])('ends with exactly the four files after SIGKILL in model call %i of the demo', async nth => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const first = await startDemo(dir)
    await until(`model call ${nth}`, () => peek(dir).calls >= nth)
    first.child.kill('SIGKILL')
    expect((await first.exit).signal).toBe('SIGKILL')
    const second = await startDemo(dir)
    await finishDemo(dir, second.port, codes[0]!)
    second.child.kill('SIGKILL')
    await second.exit
    // Once more, after everything is done: nothing is made again.
    const third = await startDemo(dir)
    third.child.kill('SIGTERM')
    expect((await third.exit).code).toBe(0)
    expect(peek(dir).files).toHaveLength(4)
  })

  it('shows in the demo how two agents work at the same time after one message', async () => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const demo = await startDemo(dir)
    const owner = await client(demo.port, codes[0]!)
    const { projects: [p] } = await owner.get<ProjectsAnswer>('/api/projects')
    await owner.post(`/api/projects/${p!.id}/posts`, { requestId: 'request-chat', text: 'Compare two names' })
    let requests: RequestsAnswer['requests'] = []
    for (let i = 0; i < 1000 && requests[0]?.state !== 'finished'; i++) {
      ({ requests } = await owner.get<RequestsAnswer>(`/api/projects/${p!.id}/requests`))
      await new Promise(r => setTimeout(r, 20))
    }
    expect(requests).toMatchObject([{ state: 'finished', decisions: [{ kind: 'step', tasks: [{ agent: { name: 'Researcher' }, state: 'done' }, { agent: { name: 'Product Manager' }, state: 'done' }] }, { kind: 'finish' }] }])
    demo.child.kill('SIGTERM')
    expect((await demo.exit).code).toBe(0)
  })

  it('goes on in the demo with the backup while a file makes the first model fail', async () => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const failFile = join(dir, 'fail')
    writeFileSync(failFile, 'credit')
    const demo = await serve('demo/main.ts', { CORPO_DEMO_DIR: dir, CORPO_DEMO_PACE: '0.05', CORPO_DEMO_FAIL: failFile })
    await finishDemo(dir, demo.port, codes[0]!)
    const owner = await client(demo.port, codes[1]!)
    const { projects: [p] } = await owner.get<ProjectsAnswer>('/api/projects')
    const { threads } = await owner.get<ProjectAnswer>(`/api/projects/${p!.id}`)
    const said = await Promise.all(threads.map(async t => (await owner.get<ThreadAnswer>(`/api/threads/${t.id}`)).steps.filter(s => s.backup).map(s => s.target)))
    const rested = 'Demo script rests for a while after a failure, so Demo backup does this task.'
    expect(said).toEqual([['No credit at Demo, so Demo backup goes on.'], [rested], [rested]])
    const answer = await owner.get<ModelsAnswer>('/api/models')
    expect(answer.models.map(m => [m.name, m.rest?.reason ?? null])).toEqual([['Demo script', 'credit'], ['Demo backup', null]])
    demo.child.kill('SIGTERM')
    expect((await demo.exit).code).toBe(0)
  })

  it.each(['credit', 'key', 'missing', 'busy', 'failing', 'unreachable'])('can make the first model of the demo fail for the reason %s', async reason => {
    const failure = await failsFor(standIn(), () => reason).complete([], [], { remainingMs: 1000 }).catch((e: unknown) => e)
    expect(problemOfFailure(failure, 1, 'Demo').switchFor).toBe(reason)
  })

  it('shows in the demo six skills, a thread that opened one and two that opened none', async () => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const demo = await startDemo(dir)
    await finishDemo(dir, demo.port, codes[0]!)
    const owner = await client(demo.port, codes[1]!)
    const { skills } = await owner.get<SkillsAnswer>('/api/skills')
    expect(skills.map(s => [s.name, s.version, s.agents.map(a => a.name), s.openedThisWeek, s.problem !== null])).toEqual([
      ['tone-of-voice', 3, ['Product Manager', 'Designer'], 0, false], ['landing-page-copy', 2, ['Designer'], 1, false], ['fact-check', 2, ['Researcher', 'Product Manager'], 0, false],
      ['weekly-report', 1, ['Product Manager'], 0, false], ['interview-notes', 1, [], 0, false], ['seo-basics', 1, ['Researcher'], 0, true],
    ])
    expect(skills.at(-1)!.problem).toContain('from line 4 on')
    const { projects: [p] } = await owner.get<ProjectsAnswer>('/api/projects')
    const { threads } = await owner.get<ProjectAnswer>(`/api/projects/${p!.id}`)
    const opened = await Promise.all(threads.map(async t => (await owner.get<ThreadAnswer>(`/api/threads/${t.id}`)).task!.skills.filter(s => s.opened).map(s => s.name)))
    expect(opened).toEqual([[], [], ['landing-page-copy']])
    demo.child.kill('SIGTERM')
    expect((await demo.exit).code).toBe(0)
  })

  it('without a key asks the owner, for the thread and for a post in the chat', async () => {
    const dir = tempDir()
    const codes = await withAccount(dir)
    const engine = openEngine({ dataDir: dir, modelFor: () => NO_MODEL })
    seedChain(engine)
    await engine.close()
    const p = await serve('src/main.ts', { CORPO_DATA_DIR: dir })
    await until('the question is asked', () => peek(dir).open === 1)
    expect(peek(dir)).toMatchObject({ tasks: ['needs_you', 'waiting'], reasons: ['no_model'], calls: 0 })
    const owner = await client(p.port, codes[0]!)
    const { projects } = await owner.get<ProjectsAnswer>('/api/projects')
    expect(await owner.post<PostAnswer>(`/api/projects/${projects[0]!.id}/posts`, { requestId: 'request-1', text: 'Hello' })).toMatchObject({ delivered: true, delivery: 'waiting' })
    await until('the coordinator asks too', () => peek(dir).open === 2)
    expect(peek(dir)).toMatchObject({ reasons: ['no_model', 'no_model'], calls: 0 })
    const { questions } = await owner.get<QuestionsAnswer>('/api/questions')
    for (const q of questions) expect(q.text).toContain('Settings, AI models')
    // The question of the coordinator belongs to the chat, not to a thread that nobody can see.
    expect(questions[1]).toMatchObject({ agent: { name: 'Coordinator' }, threadId: projects[0]!.chatThreadId })
    p.child.kill('SIGTERM')
    expect((await p.exit).code).toBe(0)
    expect(p.output).not.toMatch(/Hello|Landing page/)
  })

  it('ends with an error code when the disk fails', async () => {
    const dir = tempDir()
    const first = await startDemo(dir, 0.3)
    await until('the agent works', () => peek(dir).calls >= 1)
    chmodSync(join(dir, 'files'), 0o500)
    const end = await first.exit
    chmodSync(join(dir, 'files'), 0o700)
    expect(end.code, first.output).toBe(1)
    expect(first.output).toContain('The database or the disk failed')
  })

  it('says in plain words why it does not start', async () => {
    const dir = tempDir()
    await withAccount(dir)
    const fails = async (env: Record<string, string>, message: string) => {
      const p = run(['src/main.ts'], { PORT: '1', CORPO_DATA_DIR: dir, ...env })
      expect((await p.exit).code).toBe(1)
      expect(p.output).toContain(message)
      expect(p.output).not.toMatch(/\n\s+at /)
    }
    await fails({ CORPO_ORIGIN: 'http://corpo.example' }, 'CORPO_ORIGIN must start with https://')
    const running = await serve('src/main.ts', { CORPO_DATA_DIR: dir })
    await fails({}, 'Another Corpo server is already using this database.')
    await fails({ CORPO_DATA_DIR: tempDir(), PORT: String(running.port) }, 'The port is already in use')
    await fails({ CORPO_DATA_DIR: tempDir(), PORT: String(await freePort()), CORPO_PAGES_PORT: String(running.port) }, 'where the pages of the Designer and of plugins are shown, is already in use')
    running.child.kill('SIGTERM')
    await running.exit
    writeFileSync(join(dir, 'master.key'), Buffer.alloc(32))
    await fails({}, 'does not belong to this account')
    rmSync(join(dir, 'master.key'))
    await fails({}, 'The master key is missing')
  })
})

describe('the account commands', () => {
  /** Types what the owner would type, each answer when its question is on the screen. */
  async function account(command: 'create' | 'reset', dir: string, password = PASSWORD, wrongFirst = false) {
    const p = run(['src/accounts/cli.ts', command], { CORPO_DATA_DIR: dir })
    const type = async (question: string, answer: () => string) => {
      await until(`"${question}"`, () => p.ended || p.output.includes(question))
      if (!p.ended) p.child.stdin.write(`${answer()}\n`)
    }
    if (command === 'create') await type('Your name', () => NAME)
    await type('Password', () => password)
    await type('same password again', () => password)
    const link = () => new URL(/otpauth:\S+/.exec(p.output)![0])
    const code = () => {
      const bits = [...link().searchParams.get('secret')!].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
      return codeAt(Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2))), timeStep(Date.now()))
    }
    if (wrongFirst) {
      await type('The code that the app shows now', () => 'wrong')
      await type('This code is wrong', code)
    } else await type('The code that the app shows now', code)
    const { code: exit } = await p.exit
    return { exit, output: p.output, backupCodes: p.output.match(/^ {2}([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/gm)?.map(c => c.trim()) ?? [] }
  }

  it('create one account, refuse a second one, and reset ends every session', async () => {
    const dir = tempDir()
    expect((await account('reset', dir)).output).toContain('There is no account yet')
    const made = await account('create', dir, PASSWORD, true)
    expect(made.exit, made.output).toBe(0)
    expect(made.backupCodes).toHaveLength(10)
    expect(made.output).not.toContain(PASSWORD)
    const second = await account('create', dir)
    expect([second.exit, second.output.includes('There is already an account')]).toEqual([1, true])

    const server = await serve('src/main.ts', { CORPO_DATA_DIR: dir })
    const owner = await client(server.port, made.backupCodes[0]!)
    expect(await owner.status('/api/projects')).toBe(200)
    for (const command of ['create', 'reset'] as const) {
      const refused = await account(command, dir)
      expect([refused.exit, refused.output]).toEqual([1, 'The Corpo server is running. Stop it first, then run this command again.\n'])
    }
    expect(await owner.status('/api/projects')).toBe(200)
    server.child.kill('SIGTERM')
    await server.exit
    expect(peek(dir).sessions).toBe(1)

    const reset = await account('reset', dir, 'another long password')
    expect(reset.exit, reset.output).toBe(0)
    expect(peek(dir).sessions).toBe(0)
    const again = await serve('src/main.ts', { CORPO_DATA_DIR: dir })
    const origin = `http://127.0.0.1:${again.port}`
    const signIn = async (password: string, code: string) =>
      (await fetch(`${origin}/api/sign-in`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ password, code }) })).status
    expect(await signIn(PASSWORD, made.backupCodes[1]!)).toBe(401)
    expect(await signIn('another long password', made.backupCodes[1]!)).toBe(401)
    expect(await signIn('another long password', reset.backupCodes[0]!)).toBe(200)
  })

  it('save nothing when the password is short or the input ends', async () => {
    const dir = tempDir()
    const short = await account('create', dir, 'short')
    expect([short.exit, short.output.includes('at least 12 characters. Nothing was saved.')]).toEqual([1, true])
    const p = run(['src/accounts/cli.ts', 'create'], { CORPO_DATA_DIR: dir })
    p.child.stdin.end('Olive\n')
    expect((await p.exit).code).toBe(1)
    expect(p.output).toContain('The input ended, so nothing was saved.')
    expect((await account('reset', dir)).output).toContain('There is no account yet')
  })
})

describe('demo:reset', () => {
  it('removes only the demo folder, and not while the demo runs', async () => {
    const parent = tempDir()
    const dir = join(parent, 'demo')
    writeFileSync(join(parent, 'keep'), 'x')
    const reset = async (folder = dir) => {
      const p = run(['demo/reset.ts'], { CORPO_DEMO_DIR: folder })
      return [(await p.exit).code, p.output]
    }
    const demo = await startDemo(dir)
    expect(await reset()).toEqual([1, 'The demo is running. Stop it first.\n'])
    demo.child.kill('SIGTERM')
    await demo.exit
    expect((await reset())[0]).toBe(0)
    expect(readdirSync(parent)).toEqual(['keep'])
    expect(await reset()).toEqual([0, 'There is no demo data.\n'])
    expect((await reset(parent))[0]).toBe(1)
    expect(readdirSync(parent)).toEqual(['keep'])
  })
})
