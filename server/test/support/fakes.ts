// Stand-ins for the outside services, over real HTTP on this machine. Nothing here reaches the internet.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from 'node:http'
import { createServer as createTlsServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ProviderMessage, ProviderTool } from '@mainactordev/steward'
import { CUT, NOT_RUN } from '../../src/engine/history.ts'
import { fetchPage, type FetchOptions } from '../../src/plugins/web/fetch.ts'

const servers = new Set<Server>()
export async function closeFakes(): Promise<void> {
  for (const s of servers) {
    s.closeAllConnections()
    await new Promise(done => s.close(done))
  }
  servers.clear()
}

async function listen(server: Server): Promise<number> {
  servers.add(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}
const bodyOf = async (req: IncomingMessage): Promise<string> => {
  let text = ''
  for await (const part of req.setEncoding('utf8')) text += part
  return text
}
const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body))
}

// z.ai

export interface ModelRequest { model: string; messages: ProviderMessage[]; tools?: ProviderTool[]; [field: string]: unknown }
export interface Say {
  text?: string
  thinking?: string
  calls?: { id?: string; name: string; args: object | string }[]
  finish?: string | null
  /** Null leaves the numbers out. */
  usage?: { in: number; cached?: number; out: number } | null
  /** Closes the connection in the middle: "clean" without an error, "hard" with one. */
  cut?: 'clean' | 'hard'
}
export type Reply = Say | { status: number; code?: string; text?: string; retryAfter?: number; location?: string }

/** Sends an answer in small pieces, the arguments of a tool call too. */
async function stream(res: ServerResponse, s: Say): Promise<void> {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = async (delta: object, rest: object = {}) => {
    res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta, ...rest }] })}\n\n`)
    await new Promise(r => setImmediate(r))
  }
  const pieces = (text: string) => text.match(/[\s\S]{1,40}/g) ?? []
  await send({ role: 'assistant' })
  for (const p of pieces(s.thinking ?? 'I think about it.')) await send({ reasoning_content: p })
  for (const p of pieces(s.text ?? '')) await send({ content: p })
  for (const [index, c] of (s.calls ?? []).entries()) {
    await send({ tool_calls: [{ index, id: c.id ?? `call_${index}`, type: 'function', function: { name: c.name, arguments: '' } }] })
    const args = typeof c.args === 'string' ? c.args : JSON.stringify(c.args)
    const all = pieces(args)
    for (const p of s.cut ? all.slice(0, Math.ceil(all.length / 2)) : all) await send({ tool_calls: [{ index, function: { arguments: p } }] })
  }
  if (s.cut === 'hard') { res.destroy(); return }
  if (s.cut === 'clean') { res.end(); return }
  await send({}, { finish_reason: s.finish === undefined ? s.calls?.length ? 'tool_calls' : 'stop' : s.finish })
  const u = s.usage === undefined ? { in: 1000, cached: 0, out: 100 } : s.usage
  if (u) res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: u.in, completion_tokens: u.out, prompt_tokens_details: { cached_tokens: u.cached ?? 0 } } })}\n\n`)
  res.end('data: [DONE]\n\n')
}

/** `answer` gets the request and its number, from 0. */
export async function fakeZai(answer: (request: ModelRequest, n: number) => Reply | Promise<Reply>) {
  const requests: ModelRequest[] = []
  const headers: IncomingMessage['headers'][] = []
  const state = { modelsStatus: 200 }
  const port = await listen(createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/v4/models') { headers.push(req.headers); return json(res, state.modelsStatus, { error: { message: `bad key ${req.headers.authorization}` } }) }
    if (req.method !== 'POST' || req.url !== '/v4/chat/completions') return json(res, 404, {})
    const request = JSON.parse(await bodyOf(req)) as ModelRequest
    headers.push(req.headers)
    requests.push(request)
    const reply = await answer(request, requests.length - 1)
    // A real service may repeat the key in its error, so this one always does.
    if ('status' in reply) return json(res, reply.status, { error: { code: reply.code ?? '1', message: `${reply.text ?? 'no'} ${req.headers.authorization}` } }, { ...(reply.retryAfter ? { 'retry-after': String(reply.retryAfter) } : {}), ...(reply.location ? { location: reply.location } : {}) })
    await stream(res, reply)
  }))
  return { baseUrl: `http://127.0.0.1:${port}/v4`, modelsUrl: `http://127.0.0.1:${port}/v4/models`, requests, headers, state }
}
export type FakeZai = Awaited<ReturnType<typeof fakeZai>>

export type Role = 'coordinator' | 'researcher' | 'manager'
export const roleOf = (r: ModelRequest): Role => {
  const prompt = r.messages[0]!.content ?? ''
  return prompt.startsWith('You are the coordinator') ? 'coordinator' : prompt.startsWith('You are the Researcher') ? 'researcher' : 'manager'
}
/** Each role goes through its own list of answers. A step that was cut by a restart comes again. */
export function plays(scripts: Partial<Record<Role, (Reply | ((r: ModelRequest) => Reply | Promise<Reply>))[]>>) {
  return (r: ModelRequest): Reply | Promise<Reply> => {
    const results = new Map(r.messages.filter(m => m.role === 'tool').map(m => [m.tool_call_id, m.content]))
    const done = r.messages.filter(m => m.role === 'assistant' && (m.tool_calls ?? []).every(c => ![CUT, NOT_RUN].includes(results.get(c.id) ?? ''))).length
    const step = scripts[roleOf(r)]?.[done] ?? { text: 'I have nothing more to say.' }
    return typeof step === 'function' ? step(r) : step
  }
}
export const call = (name: string, args: object = {}): Say => ({ calls: [{ name, args }] })

// Tavily

export interface FakeResult { title: string; url: string; content: string; score?: number }
export async function fakeTavily(find: (query: string, n: number) => FakeResult[] | { status: number } | { raw: string } = () => []) {
  const requests: { body: Record<string, unknown>; key: string | undefined }[] = []
  const state = { usageStatus: 200, credits: 1 as number | null }
  const port = await listen(createServer(async (req, res) => {
    const key = req.headers.authorization
    if (req.url === '/usage') return json(res, state.usageStatus, { key: { usage: 5 }, detail: key })
    const body = JSON.parse(await bodyOf(req)) as Record<string, unknown>
    requests.push({ body, key })
    const found = find(String(body.query), requests.length - 1)
    if (Array.isArray(found)) return json(res, 200, { query: body.query, results: found.map(r => ({ score: 0.9, ...r })), ...(state.credits === null ? {} : { usage: { credits: state.credits } }) })
    if ('raw' in found) return res.writeHead(200, { 'content-type': 'application/json' }).end(found.raw)
    json(res, found.status, { detail: { error: `refused ${key}` } })
  }))
  return { url: `http://127.0.0.1:${port}/search`, usageUrl: `http://127.0.0.1:${port}/usage`, requests, state }
}
export type FakeTavily = Awaited<ReturnType<typeof fakeTavily>>

// SearXNG

export interface FakeEntry { title?: string | null; url: string; content?: string | null; score?: number | null; engine?: string; engines?: string[] }
export type SearxReply = FakeEntry[] | { results?: FakeEntry[]; blocked: [name: string, reason: string][] } | RequestListener
/** Entries without an engine come from "google cse". A listener answers by itself. */
export async function fakeSearxng(find: (query: string, n: number) => SearxReply = () => []) {
  const requests: { method: string | undefined; path: string; query: Record<string, string>; headers: IncomingMessage['headers'] }[] = []
  const state = { find }
  const port = await listen(createServer((req, res) => {
    const url = new URL(req.url ?? '', 'http://x')
    requests.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers })
    const found = state.find(url.searchParams.get('q') ?? '', requests.length - 1)
    if (typeof found === 'function') return void found(req, res)
    const [entries, blocked] = Array.isArray(found) ? [found, []] : [found.results ?? [], found.blocked]
    json(res, 200, {
      query: url.searchParams.get('q'), number_of_results: 0, answers: [], corrections: [], infoboxes: [], suggestions: [], unresponsive_engines: blocked,
      results: entries.map(({ engine = 'google cse', engines = [engine], ...e }) => ({ title: 'T', content: 'c', score: 1, category: 'general', ...e, engine, engines })),
    })
  }))
  return { url: `http://127.0.0.1:${port}`, requests, state }
}
export type FakeSearxng = Awaited<ReturnType<typeof fakeSearxng>>

// The web: one https server that plays every site. The names lead to public addresses, and only the last step, from the
// checked address to a socket, leads here. So every check of the real reader runs.

export const PUBLIC_IP = '93.184.215.14'

export async function fakeWeb(sites: Record<string, RequestListener>, names: Record<string, string[]> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'corpo-cert-'))
  const certified = Object.keys(sites).filter(n => !n.startsWith('wrong-name'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=corpo-test', '-keyout', join(dir, 'key'), '-out', join(dir, 'cert'),
    '-addext', `subjectAltName=${certified.map(n => `DNS:${n}`).join(',')}`], { stdio: 'ignore' })
  const ca = readFileSync(join(dir, 'cert'), 'utf8')
  const requests: { host: string; url: string; headers: IncomingMessage['headers'] }[] = []
  /** The addresses that a connection was opened to. */
  const connected: string[] = []
  const server = createTlsServer({ key: readFileSync(join(dir, 'key')), cert: ca }, (req, res) => {
    const host = req.headers.host ?? ''
    requests.push({ host, url: req.url ?? '', headers: req.headers })
    const site = sites[host]
    if (site) site(req, res); else res.writeHead(404).end()
  })
  const port = await listen(server as unknown as Server)
  const options: FetchOptions = {
    resolver: async name => {
      const found = names[name] ?? (sites[name] ? [PUBLIC_IP] : undefined)
      if (!found) throw new Error('ENOTFOUND')
      return found.map(address => ({ address, family: address.includes(':') ? 6 as const : 4 as const }))
    },
    connect: address => {
      connected.push(address)
      return { host: '127.0.0.1', port, ca }
    },
  }
  return { requests, connected, options, open: (url: string, more: FetchOptions = {}) => fetchPage(url, { ...options, ...more }) }
}
export type FakeWeb = Awaited<ReturnType<typeof fakeWeb>>

export const page = (html: string, type = 'text/html; charset=utf-8'): RequestListener => (_req, res) => { res.writeHead(200, { 'content-type': type }).end(html) }
