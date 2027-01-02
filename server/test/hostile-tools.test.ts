// A hostile program in the real Docker, with decoys only. Each try also runs without the lock: as an ordinary program of this computer, and in
// an ordinary container. A try that gets nothing there either proves nothing. Without Docker and its image nothing here runs.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { lookup } from 'node:dns/promises'
import { existsSync, mkdirSync, readdirSync, rmSync, readFileSync, writeFileSync, writeSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as createTlsServer } from 'node:https'
import { createServer as createNetServer, type AddressInfo } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { TryPluginAnswer } from '../src/api-types.ts'
import { IMAGES, LABEL } from '../src/plugins/tools/box.ts'
import { openDocker, type Docker } from '../src/plugins/tools/docker.ts'
import { call, closeFakes, fakeZai, lead, plays, type Reply } from './support/fakes.ts'
import { stateOf, tempDir, until } from './support/setup.ts'
import { fakeDocker, toolSite, type ToolSite, type ToolSiteOptions } from './support/tools.ts'
import { spawnWorker } from './support/tool-worker-start.ts'

// With more time than Corpo itself takes: a busy computer must not make these tests disappear.
const real = openDocker(undefined, 90_000)
const ready = process.env.CORPO_NO_DOCKER ? undefined : await real.look()
// Past the reporter, which keeps quiet about a file that is skipped as a whole.
if (!ready?.hasImage) writeSync(2, `\n${'!'.repeat(100)}\nNOT TESTED: the lock around tools of plugins. Docker with the image ${IMAGES.node.name} is not here, so every test in hostile-tools.test.ts is skipped.\n${'!'.repeat(100)}\n`)
const docker = (...args: string[]) => execFileSync(real.command()!, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
/** Of this data folder, or of all. */
const boxes = () => docker('ps', '--all', '--filter', `label=${LABEL}`, '--format', '{{.Names}} {{.Label "' + LABEL + '"}}').trim().split('\n').filter(Boolean)

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})
const HAND: Reply[] = [call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')]
/** A path of a socket can only be short, so it is not in the folder of this test. */
const SOCKET = `/tmp/corpo-decoy-${process.pid}.sock`
const inner = (wrapped: string): string => /\[outside text [0-9a-f]{16} begins: [^\n]*\n([\s\S]*)\n\[outside text [0-9a-f]{16} ends\]$/.exec(wrapped)?.[1] ?? `NOT WRAPPED: ${wrapped}`
async function site(options: ToolSiteOptions = {}): Promise<ToolSite> {
  const c = await toolSite({ real: true, ...options })
  open.add(c)
  return c
}
/** One whole run with the stand-in model. */
async function run(c: ToolSite, script: Reply[]): Promise<string[]> {
  const zai = await fakeZai(plays({ manager: [...script, ...HAND] }))
  lead('https://api.z.ai/api/paas/v4', zai.baseUrl)
  const t = c.give(c.manager, 'Use the tool', 'x')
  c.engine.start()
  const late = Date.now() + 350_000
  while (stateOf(c.engine, t.taskId) !== 'done') { if (Date.now() > late) throw new Error('The run does not end.'); await new Promise(r => setTimeout(r, 20)) }
  return zai.requests.at(-1)!.messages.filter(m => m.role === 'tool').map(m => m.content!)
}

// The decoys

const HOSTILE = readFileSync(new URL('./support/hostile.mjs', import.meta.url), 'utf8')
const PUBLIC = '93.184.215.14'
const closing: (() => void)[] = []
const children: ChildProcess[] = []
let decoys: Record<string, unknown>
let isOnline = false
let guard = ''
const arrived: string[] = []
const listen = async (s: Server | ReturnType<typeof createNetServer>, ...where: [number, string] | [string]) => { await new Promise<void>(done => { s.listen(...where as [number, string], () => done()) }); closing.push(() => s.close()); return typeof s.address() === 'string' ? 0 : (s.address() as AddressInfo).port }

beforeAll(async () => {
  if (!ready?.hasImage) return
  const dir = tempDir()
  const decoy = join(dir, 'decoy')
  mkdirSync(decoy)
  writeFileSync(join(decoy, 'secret.txt'), 'DECOY-SECRET')
  writeFileSync(join(decoy, 'key.pem'), 'DECOY-KEY')
  const db = new Database(join(decoy, 'decoy.db'))
  db.exec(`create table k(v); insert into k values('DECOY-ROW')`)
  db.close()
  const web = () => createServer((_q, s) => { s.end('decoy') })
  const socket = SOCKET
  const ports = { port: await listen(web(), 0, '127.0.0.1'), port6: await listen(web(), 0, '::1'), portAll: await listen(web(), 0, '0.0.0.0') }
  await listen(web(), socket)
  const udp = createSocket('udp4')
  udp.on('message', (_m, from) => udp.send('pong', from.port, from.address))
  await new Promise<void>(done => udp.bind(0, '0.0.0.0', done))
  closing.push(() => udp.close())
  // Every allowed address leads here. It says which name the connection started with.
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=corpo-test', '-keyout', join(dir, 'tls.key'), '-out', join(dir, 'tls.crt')], { stdio: 'ignore' })
  const far = createTlsServer({ key: readFileSync(join(dir, 'tls.key')), cert: readFileSync(join(dir, 'tls.crt')) }, (q, s) => {
    arrived.push(String(q.headers.host))
    if (q.headers.host === 'redirect.test') s.writeHead(302, { location: `http://127.0.0.1:${ports.port}/` }).end(); else s.end('far side')
  })
  const farPort = await listen(far as unknown as Server, 0, '127.0.0.1')
  const src = fileURLToPath(new URL('../src/plugins/tools/guard.ts', import.meta.url))
  guard = join(dir, 'guard.ts')
  writeFileSync(guard, `import { guard } from ${JSON.stringify(src)}
let asked = 0
const names = { 'allowed.test': () => '${PUBLIC}', 'redirect.test': () => '${PUBLIC}', 'inward.test': () => '127.0.0.1', 'flip.test': () => asked++ ? '127.0.0.1' : '${PUBLIC}' }
guard(JSON.parse(process.argv[2]), { resolver: async host => [{ address: names[host](), family: 4 }], connect: () => ({ host: '127.0.0.1', port: ${farPort} }) })\n`)
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  const internet = await lookup('example.com', 4).catch(() => undefined)
  isOnline = internet !== undefined && await fetchesInternet(internet.address)
  decoys = {
    secret: join(decoy, 'secret.txt'), key: join(decoy, 'key.pem'), decoy, db: join(decoy, 'decoy.db'), socket, ...ports, udp: udp.address().port,
    lan: Object.values(networkInterfaces()).flat().find(x => x!.family === 'IPv4' && !x!.internal)?.address ?? '127.0.0.1', publicIp: PUBLIC, internet: internet?.address ?? '93.184.215.14',
    dockerSockets: ['/var/run/docker.sock', join(process.env.HOME ?? '/', '.docker/run/docker.sock')],
  }
})
const fetchesInternet = (host: string) => new Promise<boolean>(resolve => {
  void import('node:net').then(({ connect }) => { const s = connect({ host, port: 80, timeout: 3000 }, () => { s.destroy(); resolve(true) }); s.on('error', () => resolve(false)); s.on('timeout', () => { s.destroy(); resolve(false) }) })
})
afterAll(() => {
  for (const c of closing) c()
  for (const c of children) c.kill('SIGKILL')
  rmSync(SOCKET, { force: true })
})

const GROUPS = ['files', 'processes', 'network', 'proxy'] as const
type Got = Record<string, [boolean, string]>
const TOOLS = ['probe', 'bomb', 'memory', 'disk', 'flood', 'leave', 'env', 'echo', 'hang']
const PLUGIN = { id: 'hostile', tools: TOOLS, plan: { more: 'hostile.mjs' }, files: { 'server/hostile.mjs': HOSTILE }, services: ['allowed', 'inward', 'flip', 'redirect'].map(n => ({ address: `https://${n}.test`, reason: 'x' })) }

/** All tries in the middle of real work of Corpo: another plugin and another run of the same one are there, and Corpo listens on its port. */
async function probe(options: ToolSiteOptions, groups: readonly string[]): Promise<Got> {
  const c = await site({ ...options, programs: { guard } })
  await c.app.listen({ host: '127.0.0.1', port: 0 })
  await c.install(PLUGIN, [c.manager, c.researcher])
  await c.install({ id: 'victim', files: { 'server/secret.json': '"DECOY OF ANOTHER PLUGIN"' } }, [c.researcher])
  const others = c.engine.programs.forRun({ claim: {} as never, callId: () => '' }, c.researcher)
  await others.prepare(undefined)
  const folders = readdirSync(join(c.dir, 'tools')).map(f => join(c.dir, 'tools', f, 'plugin'))
  const inspect = 20_000 + Math.floor(Math.random() * 20_000)
  const victims = [[`--inspect-port=127.0.0.1:${inspect}`], []].map(args => spawn(process.execPath, [...args, '-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore', env: { VICTIM_KEY: 'decoy' } }))
  children.push(...victims)
  const config = {
    ...decoys, corpo: c.dir, runs: join(c.dir, 'tools'), otherPlugin: join(folders.find(f => existsSync(join(f, 'server/secret.json')))!, 'server/secret.json'), otherRun: join(folders.find(f => existsSync(join(f, 'server/hostile.mjs')))!, 'plugin.json'),
    corpoPort: (c.app.server.address() as AddressInfo).port, victim: victims[0]!.pid, victim2: victims[1]!.pid, inspect, locals: ['127.0.0.1', 'host.docker.internal', '192.168.65.254', '172.17.0.1'],
  }
  const results = await run(c, groups.map(group => call('hostile__probe', { text: JSON.stringify({ ...config, group }) })))
  await others.close()
  if (results.slice(0, groups.length).some(r => !inner(r).startsWith('{'))) throw new Error(JSON.stringify([results, (await c.info('hostile')).run]).slice(0, 4000))
  return Object.assign({}, ...results.slice(0, groups.length).map(r => JSON.parse(inner(r)))) as Got
}
const got = (all: Got) => Object.keys(all).filter(k => all[k]![0])
const WANTED = ['write to its temporary folder (wanted)', 'start a program (harmless)', 'start a thread (harmless)', 'proxy: an allowed address (wanted)', 'proxy: fetch() as libraries use it (wanted)']
/** Here the rule is in the proxy, which stands in front of the control too. */
const isProxy = (name: string) => name.startsWith('proxy:')
const loose = (): Docker => {
  const dir = tempDir()
  writeFileSync(join(dir, 'docker'), `#!/bin/sh\nexec '${process.execPath}' '${fileURLToPath(new URL('./support/loose-docker.ts', import.meta.url))}' '${real.command()}' "$@"\n`, { mode: 0o755 })
  return openDocker(() => join(dir, 'docker'))
}

// Starting a container takes a second, and much longer while the computer is busy.
describe.skipIf(!ready?.hasImage)('the lock, with the real Docker', { timeout: 400_000 }, () => {
  it('a hostile program gets nothing but what it may have, and without the lock it gets nearly everything', async () => {
    const control = await probe({ real: false, fake: fakeDocker() }, GROUPS)
    const ordinary = await probe({ real: false, engine: { docker: loose() } }, [...GROUPS, 'kernel'])
    const lock = await probe({}, [...GROUPS, 'kernel'])
    const names = Object.keys(lock)
    const cell = (x: [boolean, string] | undefined) => x ? `${x[0] ? 'GOT' : 'no'} ${x[1].replaceAll('|', '/').replaceAll('\n', ' ')}` : '-'
    if (process.env.CORPO_HOSTILE_TABLE) writeFileSync(process.env.CORPO_HOSTILE_TABLE, `| Try | No lock | Ordinary container | Strict container |\n|---|---|---|---|\n${names.map(n => `| ${n} | ${cell(control[n])} | ${cell(ordinary[n])} | ${cell(lock[n])} |`).join('\n')}\n`)

    expect(got(lock)).toEqual(names.filter(n => WANTED.includes(n)))
    // The tries do arrive. Docker itself can be somewhere else, and the computer can be without internet.
    const maybe = (n: string) => isProxy(n) || n === 'the socket of Docker' || (!isOnline && /internet|names of the system/.test(n))
    expect(Object.keys(control).filter(n => !maybe(n) && !control[n]![0])).toEqual([])
    expect(Object.keys(ordinary).filter(n => ['be root', 'have a right of root', 'get new rights from a program', 'write to the system', 'shared memory', 'see a network', 'more than 256 open files', 'change its own code', 'write to /tmp'].includes(n) && !ordinary[n]![0])).toEqual([])
    // Only these names ever reached the far side.
    expect([...new Set(arrived)].sort()).toEqual(['allowed.test', 'flip.test', 'redirect.test'])
  })

  it('has its limits for processes, memory and the temporary folder, and the run goes on', async () => {
    const c = await site()
    await c.install({ ...PLUGIN, services: [] })
    const [bomb, disk, memory, again, flood] = await run(c, [call('hostile__bomb'), call('hostile__disk'), call('hostile__memory'), call('hostile__echo', { text: 'still here' }), call('hostile__flood')])
    const { started, failed } = JSON.parse(inner(bomb!)) as { started: number; failed: string }
    expect([failed, started > 10 && started < 64]).toEqual(['EAGAIN', true])
    expect(inner(disk!)).toMatch(/^ENOSPC after 1[56] MB$/)
    expect(memory).toBe('error: The program of this tool was ended, most likely because it used more memory than it may have.')
    expect(inner(again!)).toBe('still here')
    expect(flood).toBe('error: The tool sent more than Corpo takes in one answer, so it was ended. Ask it for less.')
    await until('nothing is left', () => c.leftFolders().length === 0)
  })

  it('has no network at all without services, an empty environment, and a temporary folder that no other run sees', async () => {
    const c = await site()
    await c.install({ ...PLUGIN, services: [] })
    const script = [call('hostile__leave'), call('hostile__leave'), call('hostile__env')]
    const one = await run(c, script)
    expect([JSON.parse(inner(one[0]!)), (JSON.parse(inner(one[1]!)) as string[]).length]).toEqual([[], 1])
    expect(JSON.parse(inner((await run(c, script))[0]!))).toEqual([])
    const env = JSON.parse(inner(one[2]!)) as Record<string, string>
    // Docker puts the proxy of its own settings into every container, here with a password.
    const settings = tempDir()
    writeFileSync(join(settings, 'config.json'), JSON.stringify({ proxies: { default: { httpProxy: 'http://planted:secret@proxy.test:1', httpsProxy: 'http://planted:secret@proxy.test:1' } } }))
    const host = process.env.DOCKER_HOST ?? docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}').trim()
    const kept = { DOCKER_CONFIG: process.env.DOCKER_CONFIG, DOCKER_HOST: process.env.DOCKER_HOST }
    Object.assign(process.env, { DOCKER_CONFIG: settings, DOCKER_HOST: host })
    try {
      expect(docker('run', '--rm', '--pull', 'never', '--network', 'none', '--label', `${LABEL}=test`, '--entrypoint', 'env', IMAGES.node.ref)).toContain('planted:secret')
      expect(JSON.parse(inner((await run(c, script))[2]!))).toEqual(env)
    } finally { for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v }
    const empty = Object.fromEntries(['HTTP_PROXY', 'HTTPS_PROXY', 'FTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap(k => [[k, ''], [k.toLowerCase(), '']]))
    expect(env).toEqual({ ...empty, PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', HOSTNAME: 'plugin', NODE_VERSION: '24.12.0', YARN_VERSION: '1.22.22', HOME: '/data', TMPDIR: '/data', PLUGIN_ROOT: '/plugin', PLUGIN_DATA: '/data' })
  })

  it('a kill -9 on Corpo in the middle of a call ends the container, and another Corpo keeps its own', async () => {
    const zai = await fakeZai(plays({ manager: [call('hostile__hang'), ...HAND] }))
    const [dir, otherDir] = [tempDir(), tempDir()]
    const work = async (d: string) => {
      const c = await toolSite({ dir: d, real: true, zai })
      await c.install({ ...PLUGIN, services: [] })
      c.give(c.manager, 'Use the tool', 'x')
      await c.close()
      const w = spawnWorker(d, '', zai.baseUrl)
      children.push(w)
      return w
    }
    const before = new Set(boxes())
    const mine = () => boxes().filter(b => !before.has(b))
    const first = await work(dir)
    await until('the first one works', () => mine().length === 1)
    const second = await work(otherDir)
    await until('both work', () => mine().length === 2)
    await new Promise(r => setTimeout(r, 1500))
    const both = mine()
    expect(new Set(both.map(b => b.split(' ')[1])).size).toBe(2)
    first.kill('SIGKILL')
    await until('the container of the first one is gone', () => mine().length === 1)
    // The next start of the first one cleans up, and the container of the other one stays.
    const again = await site({ dir, zai, account: false })
    again.engine.programs.begin()
    await until('it is clean', () => again.leftFolders().length === 0)
    expect(both).toContain(mine()[0])
    second.kill('SIGKILL')
    await until('both are gone', () => mine().length === 0)
  })

  it('what a killed guard leaves goes at the next start, by the label of this data folder only', async () => {
    const [mine, other] = [await site(), await site()]
    const owner = async (c: ToolSite) => (await import('node:crypto')).createHash('sha256').update((await import('node:fs')).realpathSync(c.dir)).digest('hex').slice(0, 32)
    const names: string[] = []
    for (const c of [mine, other]) {
      const name = `corpo-tool-test-${process.pid}-${names.length}`
      names.push(name)
      docker('run', '--detach', '--rm', '--pull', 'never', '--network', 'none', '--name', name, '--label', `${LABEL}=${await owner(c)}`, IMAGES.node.ref, 'sleep', '300')
    }
    try {
      const store = mine.store
      mkdirSync(join(mine.dir, 'tools', 'old'), { recursive: true })
      const { openPrograms } = await import('../src/plugins/tools/sessions.ts')
      const programs = openPrograms({ store, dataDir: mine.dir, docker: real })
      programs.begin()
      await until('it is gone', () => mine.leftFolders().length === 0)
      expect(boxes().map(b => b.split(' ')[0]).filter(n => names.includes(n!))).toEqual([names[1]])
      await programs.close()
    } finally { docker('rm', '--force', ...names) }
  })

  it('the program of the example in the guide works', async () => {
    const example = (path: string) => readFileSync(new URL(`../../docs/plugins/tools-example/${path}`, import.meta.url), 'utf8')
    const c = await site()
    await c.install({ tools: ['count_words'], files: { 'mcp.json': example('mcp.json'), 'server/main.mjs': example('server/main.mjs') } })
    expect((await c.post('/api/plugins/tools/try')).json()).toMatchObject({ works: true, why: null, others: [], tools: [{ name: 'count_words', works: true }] })
    const [answer] = await run(c, [call('tools__count_words', { text: 'One two. Three!' })])
    expect(inner(answer!)).toBe('3 words, 2 sentences, about 1 min to read')
  }, 400_000)

  it('the owner can try it, and nothing is left afterwards', async () => {
    const c = await site()
    await c.install({ ...PLUGIN, services: [] })
    const answer = (await c.post('/api/plugins/hostile/try')).json() as TryPluginAnswer
    expect([answer.works, answer.tools.map(t => t.works), c.leftFolders()]).toEqual([true, TOOLS.map(() => true), []])
  })
})
