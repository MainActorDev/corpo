// Stands in for the program "docker": the same words, but the plugin runs as an ordinary process without any lock. So these tests show
// what Corpo does around a container, and nothing about the container itself.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'

export interface FakeState { runs: boolean; hasImage: boolean; /** "stuck" goes on until it is ended, or until the state says something else. */ pull: 'good' | 'bad' | 'stuck'; /** The exit code of every start. */ refuses?: number; /** Before a container is there. */ slowMs?: number }
interface Kept { name: string; label: string; pid: number }

const [dir = '', word = '', ...args] = process.argv.slice(2)
const state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as FakeState
appendFileSync(join(dir, 'calls.jsonl'), `${JSON.stringify([word, ...args])}\n`)
const after = (name: string) => args[args.indexOf(name) + 1]!
const at = (name: string) => join(dir, `${name}.box`)
const idOf = (name: string) => createHash('sha256').update(name).digest('hex')
const all = () => readdirSync(dir).filter(f => f.endsWith('.box')).map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Kept)
function kill(name: string): boolean {
  const box = all().find(b => b.name === name || idOf(b.name) === name)
  if (!box) return false
  try { process.kill(-box.pid, 'SIGKILL') } catch { /* it ended by itself */ }
  rmSync(at(box.name), { force: true })
  return true
}

if (!state.runs) process.exit(1)
if (word === 'image') process.exit(state.hasImage ? 0 : 1)
if (word === 'version') process.exit(0)
if (word === 'kill') process.exit(kill(args[0]!) ? 0 : 1)
if (word === 'rm') { for (const name of args.slice(1)) kill(name); process.exit(0) }
if (word === 'ps') {
  const label = after('--filter').slice('label='.length)
  for (const b of all()) if (b.label === label || b.label.startsWith(`${label}=`)) console.log(idOf(b.name))
  process.exit(0)
}
if (word === 'pull') {
  const ids = ['aaaaaaaaaaaa', 'bbbbbbbbbbbb']
  for (const id of ids) console.log(`${id}: Pulling fs layer`)
  console.log(`${ids[0]}: Pull complete`)
  let { pull } = state
  for (const end = Date.now() + 120_000; pull === 'stuck' && Date.now() < end;) {
    await new Promise(r => setTimeout(r, 50))
    // The test may be writing it at this moment.
    try { ({ pull } = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as FakeState) } catch { /* the next look finds it */ }
  }
  if (pull === 'bad') process.exit(1)
  console.log(`${ids[1]}: Pull complete`)
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ ...state, pull, hasImage: true }))
  process.exit(0)
}
if (word === 'run') {
  if (state.refuses !== undefined) process.exit(state.refuses)
  if (state.slowMs) await new Promise(r => setTimeout(r, state.slowMs))
  const folder = /"src=(.*)",dst=/.exec(after('--mount'))![1]!.replaceAll('""', '"')
  const probe = createServer().listen(0, '127.0.0.1')
  await new Promise(r => probe.once('listening', r))
  const port = String((probe.address() as AddressInfo).port)
  await new Promise(r => probe.close(r))
  const env = Object.fromEntries(args.flatMap((a, i) => args[i - 1] === '--env' ? [[a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1).replaceAll('3128', port)]] : []))
  const inside = args.slice(args.findIndex(a => a.startsWith('node@sha256:')) + 1).map(a => a.replace(/^\/plugin\//, `${folder}/`).replaceAll('3128', port))
  const data = join(dir, `${after('--name')}.data`)
  mkdirSync(data)
  const child = spawn(process.execPath, inside, { stdio: 'inherit', cwd: folder, detached: true, env: { ...env, PLUGIN_ROOT: folder, PLUGIN_DATA: data } })
  writeFileSync(at(after('--name')), JSON.stringify({ name: after('--name'), label: after('--label'), pid: child.pid! } satisfies Kept))
  child.on('close', (code, signal) => {
    if (existsSync(at(after('--name')))) rmSync(at(after('--name')))
    process.exit(signal ? 137 : code ?? 1)
  })
} else process.exit(64)
