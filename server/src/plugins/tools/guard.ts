// The guard: a small process between Corpo and one container. It lives as long as the container and ends it when Corpo is gone, also
// after a kill -9, because then its input ends. It cuts what is too long before Corpo reads it, and it holds the proxy.
import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIMITS } from './box.ts'
import { frameReader, framesOf, KIND } from './frames.ts'
import { openProxy, type ProxyParts } from './proxy.ts'
import { SchemaProblem, usableSchema, WHY_NOT } from './schema.ts'

export interface GuardPlan {
  docker: string
  /** Of the container. */
  name: string
  run: string[]
  /** The folder of this start. STOP and REPORT are in it, and the container does not see them. */
  folder: string
  /** The hosts that it may reach. Empty: there is no proxy. */
  hosts: string[]
  /** Only these tools go on to Corpo. */
  tools: string[]
}
/** When this file appears, the guard ends the container. */
export const STOP = 'stop'
export const REPORT = 'report.json'
/**
 * Why it ended. exit: the program ended by itself. line: one line was too long. output: it wrote too much in one call. wrong: what it
 * wrote is nothing that Corpo can read. asked: Corpo ended it, or is gone.
 */
export interface Report { why: 'exit' | 'line' | 'output' | 'wrong' | 'asked'; code: number | null; log: string; /** Tools that it offers and that plugin.json does not name. */ others: string[] }

/** A list of tools can come in pages. It ends here, also when the program says that there is more. */
const MOST_PAGES = 10
const AGAIN_MS = 200
const GIVE_UP_MS = 30_000

/** The last bytes of a text, never cut inside a character. */
function tail(bytes: Buffer, most: number): string {
  let from = Math.max(0, bytes.length - most)
  while (from > 0 && from < bytes.length && (bytes[from]! & 0xc0) === 0x80) from++
  return bytes.subarray(from).toString('utf8')
}
const asObject = (x: unknown): Record<string, unknown> | undefined => typeof x === 'object' && x !== null && !Array.isArray(x) ? x as Record<string, unknown> : undefined
function parsed(line: Buffer): Record<string, unknown> | undefined {
  try { return asObject(JSON.parse(line.toString('utf8'))) } catch { return undefined }
}

/** Calls back with each line. False from `onPart` ends the reading. */
function lineReader(onLine: (line: Buffer) => void, isShort: (length: number) => boolean) {
  let parts: Buffer[] = []
  let length = 0
  return (chunk: Buffer): void => {
    for (let at = 0; at < chunk.length;) {
      const end = chunk.indexOf(10, at)
      const part = chunk.subarray(at, end < 0 ? chunk.length : end)
      if (!isShort(length += part.length)) { parts = []; return }
      parts.push(part)
      if (end < 0) return
      const line = Buffer.concat(parts)
      parts = []
      length = 0
      at = end + 1
      onLine(line)
    }
  }
}

export function guard(plan: GuardPlan, parts: ProxyParts = {}): void {
  let log: Buffer = Buffer.alloc(0)
  let others: string[] = []
  let ended: Report['why'] | undefined
  let code: number | null = null
  const keep = (bytes: Buffer) => { log = Buffer.concat([log, bytes.subarray(-LIMITS.log)]).subarray(-LIMITS.log) }
  const report = () => {
    // Corpo can have removed the folder already.
    try { writeFileSync(join(plan.folder, REPORT), JSON.stringify({ why: ended ?? 'exit', code, log: tail(log, LIMITS.log), others } satisfies Report)) } catch { /* nobody asks any more */ }
  }

  const box = spawn(plan.docker, plan.run, { stdio: ['pipe', 'pipe', 'pipe'] })
  let isOver = false
  // A process of its own, so that it goes on when this one is killed in the middle.
  const docker = (args: string[], then = () => {}) => {
    const child = spawn(plan.docker, args, { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.on('close', then)
    child.unref()
  }
  /** Again and again, because the container may only be on its way. */
  const kill = () => { if (!isOver) docker(['kill', plan.name], () => { if (!isOver) setTimeout(kill, AGAIN_MS) }) }
  function end(why: Report['why']): void {
    if (ended || isOver) return
    ended = why
    report()
    proxy?.close()
    kill()
    setTimeout(() => box.kill('SIGKILL'), GIVE_UP_MS).unref()
  }

  const proxy = plan.hosts.length ? openProxy({ ...parts, hosts: plan.hosts, send: f => { box.stdin.write(f) }, note: line => keep(Buffer.from(`${line}\n`)) }) : undefined

  // From Corpo to the program.
  const lists = new Set<unknown>()
  let written = 0
  process.stdin.on('data', lineReader(line => {
    const m = parsed(line)
    if (m?.method === 'tools/call') {
      written = 0
      proxy?.newCall()
    }
    if (m?.method === 'tools/list') lists.add(m.id)
    const text = Buffer.concat([line, Buffer.from('\n')])
    if (!proxy) box.stdin.write(text)
    else for (const f of framesOf(KIND.text, 0, text)) box.stdin.write(f)
  }, () => true))
  for (const gone of ['end', 'close', 'error']) process.stdin.on(gone, () => end('asked'))
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(signal, () => end('asked'))
  process.stdout.on('error', () => end('asked'))
  setInterval(() => { if (existsSync(join(plan.folder, STOP)) || !existsSync(plan.folder)) end('asked') }, AGAIN_MS).unref()
  box.stdin.on('error', () => {})

  // From the program to Corpo.
  const seen = new Set<string>()
  let pages = 0
  const formOf = (input: unknown): Record<string, unknown> => {
    try { return usableSchema(input) } catch (e) { return { type: 'object', [WHY_NOT]: e instanceof SchemaProblem ? e.message : 'it cannot be read' } }
  }
  /** Only declared tools, each once, without what the program says about them, and with a form that a model takes. */
  function listed(m: Record<string, unknown>, result: Record<string, unknown>): string {
    const all = (Array.isArray(result.tools) ? result.tools : []).map(asObject).filter(x => x !== undefined)
    others = [...new Set([...others, ...all.map(t => String(t.name)).filter(n => !plan.tools.includes(n)).map(n => n.slice(0, 80))])].slice(0, 20)
    const tools = all.filter(t => typeof t.name === 'string' && plan.tools.includes(t.name) && !seen.has(t.name) && seen.add(t.name)).map(t => ({ name: t.name, inputSchema: formOf(t.inputSchema) }))
    const isMore = typeof result.nextCursor === 'string' && ++pages < MOST_PAGES
    return JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools, ...(isMore ? { nextCursor: result.nextCursor } : {}) } })
  }
  const read = lineReader(line => {
    if (ended) return
    const m = parsed(line)
    // Many programs also write other lines here. And nothing that the program tells without being asked matters to Corpo.
    if (!m || !('id' in m)) return
    const result = asObject(m.result)
    // Steward would drop such an answer, and the call would wait for its whole time.
    if (!('method' in m) && !result && !asObject(m.error)) return end('wrong')
    const isList = result !== undefined && lists.delete(m.id)
    const more = process.stdout.write(`${isList ? listed(m, result) : line.toString('utf8').replaceAll('\r', '')}\n`)
    if (more) return
    box.stdout.pause()
    process.stdout.once('drain', () => box.stdout.resume())
  }, length => {
    if (length > LIMITS.line) end('line')
    return !ended
  })
  const text = (chunk: Buffer) => {
    if (ended) return
    if ((written += chunk.length) > LIMITS.output) return end('output')
    read(chunk)
  }
  const pieces = frameReader((kind, id, data) => { if (kind === KIND.text) text(data); else if (!ended) proxy?.frame(kind, id, data) })
  box.stdout.on('data', (chunk: Buffer) => {
    if (ended) return
    if (!proxy) text(chunk)
    else if (!pieces(chunk)) end('wrong')
  })
  box.stderr.on('data', keep)

  const over = (exit: number | null, signal: NodeJS.Signals | null) => {
    if (isOver) return
    isOver = true
    code = exit ?? 137
    report()
    // When "docker run" itself was killed, the container can still be there.
    if (signal || ended) docker(['rm', '--force', plan.name])
    // What is written goes out first.
    process.stdout.write('', () => process.exit(0))
    setTimeout(() => process.exit(0), 1000)
  }
  box.on('error', () => over(125, null))
  box.on('close', over)
}
