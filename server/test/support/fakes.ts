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
import { fetchFeed, fetchPage, type FetchOptions } from '../../src/plugins/web/fetch.ts'

const servers = new Set<Server>()
export async function closeFakes(): Promise<void> {
  for (const s of servers) {
    s.closeAllConnections()
    await new Promise(done => s.close(done))
  }
  servers.clear()
  led.clear()
}

/** For stand-ins in other files. */
export const listenTo = (listener: RequestListener): Promise<number> => listen(createServer(listener))
async function listen(server: Server): Promise<number> {
  servers.add(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}
export const bodyOf = async (req: IncomingMessage): Promise<string> => {
  let text = ''
  for await (const part of req.setEncoding('utf8')) text += part
  return text
}
const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body))
}

/** Where calls to a real address go in a test. Everything else that is not on this machine is refused. */
const led = new Map<string, string>()
export const lead = (from: string, to: string): void => { led.set(from, to) }
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = String(input)
  for (const [from, to] of led) if (url.startsWith(`${from}/`)) return realFetch(to + url.slice(from.length), init)
  if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]|no-such-name\.invalid)[:/]/.test(url)) return Promise.reject(new TypeError(`A test tried to reach ${new URL(url).origin}`))
  return realFetch(input, init)
}

// AI providers. Each stand-in is as strict as the real service, and gives every request to the script in one shape.

export interface ModelRequest { model: string; messages: ProviderMessage[]; tools?: ProviderTool[]; [field: string]: unknown }
export interface Say {
  text?: string
  thinking?: string
  calls?: { id?: string; name: string; args: object | string }[]
  /** In the words of the OpenAI format. The other stand-in translates the known ones. */
  finish?: string | null
  /** `in` is all of the input. Null leaves the numbers out. */
  usage?: { in: number; cached?: number; written?: number; out: number } | null
  /** Closes the connection in the middle: "clean" without an error, "hard" with one. "error" says that something failed. */
  cut?: 'clean' | 'hard' | 'error'
}
export interface Refused { status: number; code?: string; type?: string; text?: string; retryAfter?: number; location?: string; html?: string }
export type Reply = Say | Refused
export type Script = (request: ModelRequest, n: number) => Reply | Promise<Reply>

export const pieces = (text: string) => text.match(/[\s\S]{1,40}/g) ?? []
export const jsonOf = (args: object | string) => typeof args === 'string' ? args : JSON.stringify(args)
export const half = (s: Say, all: string[]) => s.cut ? all.slice(0, Math.ceil(all.length / 2)) : all

/** Sends an answer in small pieces, the arguments of a tool call too. */
async function streamOpenAI(res: ServerResponse, s: Say): Promise<void> {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = async (delta: object, rest: object = {}) => {
    res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta, ...rest }] })}\n\n`)
    await new Promise(r => setImmediate(r))
  }
  await send({ role: 'assistant' })
  for (const p of pieces(s.thinking ?? 'I think about it.')) await send({ reasoning_content: p })
  for (const p of pieces(s.text ?? '')) await send({ content: p })
  for (const [index, c] of (s.calls ?? []).entries()) {
    await send({ tool_calls: [{ index, id: c.id ?? `call_${index}`, type: 'function', function: { name: c.name, arguments: '' } }] })
    for (const p of half(s, pieces(jsonOf(c.args)))) await send({ tool_calls: [{ index, function: { arguments: p } }] })
  }
  if (s.cut === 'hard') { res.destroy(); return }
  if (s.cut === 'clean') { res.end(); return }
  if (s.cut === 'error') { res.end(`data: ${JSON.stringify({ error: { message: 'busy' }, choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`); return }
  await send({}, { finish_reason: s.finish === undefined ? s.calls?.length ? 'tool_calls' : 'stop' : s.finish })
  const u = s.usage === undefined ? { in: 1000, cached: 0, out: 100 } : s.usage
  if (u) res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: u.in, completion_tokens: u.out, prompt_tokens_details: { cached_tokens: u.cached ?? 0, ...('written' in u ? { cache_write_tokens: u.written } : {}) } } })}\n\n`)
  res.end('data: [DONE]\n\n')
}

export const refuse = (req: IncomingMessage, res: ServerResponse, reply: Refused) => {
  const headers = { ...(reply.retryAfter ? { 'retry-after': String(reply.retryAfter) } : {}), ...(reply.location ? { location: reply.location } : {}) }
  if (reply.html !== undefined) return void res.writeHead(reply.status, { 'content-type': 'text/html' }).end(reply.html)
  // A real service may repeat the key in its error, so this one always does.
  const message = `${reply.text ?? 'no'} ${req.headers.authorization ?? ''}${req.headers['x-api-key'] ?? ''}`
  json(res, reply.status, { type: 'error', error: { code: reply.code ?? '1', type: reply.type ?? 'some_error', message, ...(reply.type === 'rate_limit_error' && reply.code ? { details: { error_code: reply.code } } : {}) } }, headers)
}

/** The test of a model. It is answered from `state.ping` and is not part of the script. */
export const isPing = (r: ModelRequest): boolean => r.messages[1]?.content === 'Call the tool "ping" now.'
export const pong: Say = { calls: [{ name: 'ping', args: {} }], usage: { in: 80, out: 10 } }

/** The second call of the test, with one small picture. It is answered from `state.colour`. */
export const isColour = (r: ModelRequest): boolean => r.messages[1]?.content?.startsWith('The picture has three stripes') === true
export const hasParts = (r: ModelRequest): boolean => r.messages.some(m => m.parts?.length)

interface Sent { type: string; text?: string; image_url?: { url: string } }
/** Text and pictures of a user message in one shape for both formats. Everything else stays as it was sent. */
const flat = (r: ModelRequest): ModelRequest => ({ ...r, messages: r.messages.map(m => {
  if (!Array.isArray(m.content)) return m
  const sent = m.content as unknown as Sent[]
  return { ...m, content: sent.filter(c => c.type === 'text').map(c => c.text).join(''), parts: sent.filter(c => c.type === 'image_url').map(c => {
    const [, mimeType, data] = /^data:([\w/]+);base64,(.+)$/s.exec(c.image_url!.url)!
    return { type: 'image' as const, mimeType: mimeType!, data: data! }
  }) }
}) })

/** The kinds of service that speak the OpenAI format, by what they turn down. */
export const KINDS = {
  /** Like z.ai: takes everything. */
  zai: () => undefined,
  openai: body => body.max_tokens !== undefined ? { status: 400, text: "Unsupported parameter: 'max_tokens' is not supported. Use 'max_completion_tokens' instead." } : undefined,
  noStreamOptions: body => body.stream_options !== undefined ? { status: 400, text: 'Unknown field stream_options' } : undefined,
  noUsage: () => undefined,
  noTools: body => body.tools !== undefined ? { status: 400, text: 'tools are not supported' } : undefined,
  local: (_body, headers) => headers.authorization !== undefined || headers['x-api-key'] !== undefined ? { status: 400, text: 'no key is needed here' } : undefined,
} satisfies Record<string, (body: ModelRequest, headers: IncomingMessage['headers']) => Refused | undefined>
export type Kind = keyof typeof KINDS

/** `answer` gets the request and its number, from 0. Requests that the kind turns down are only in `all`. */
export async function fakeOpenAI(answer: Script, kind: Kind = 'zai') {
  const requests: ModelRequest[] = []
  const all: ModelRequest[] = []
  const headers: IncomingMessage['headers'][] = []
  const state = { ping: pong as Reply, colour: { text: 'Yellow, blue, red.' } as Reply, /** The same question without the picture. */ colourless: { text: 'I see no picture.' } as Reply, /** Given, every request with a picture is refused with it. */ noPictures: 0 }
  const pings: ModelRequest[] = []
  const path = kind === 'zai' ? '/v4' : '/v1'
  const port = await listen(createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== `${path}/chat/completions`) return refuse(req, res, { status: 404, html: '404 page not found' })
    const raw = JSON.parse(await bodyOf(req)) as ModelRequest
    const request = flat(raw)
    headers.push(req.headers)
    all.push(raw)
    const no = state.noPictures && hasParts(request) ? { status: state.noPictures, text: 'image input is not supported' } : KINDS[kind](request, req.headers)
    if (no) return refuse(req, res, no)
    const test = isPing(request)
    const colour = isColour(request)
    if (!colour) (test ? pings : requests).push(request)
    const reply = colour ? hasParts(request) ? state.colour : state.colourless : test ? !request.tools && 'calls' in state.ping ? { text: 'pong' } : state.ping : await answer(request, requests.length - 1)
    if ('status' in reply) return refuse(req, res, reply)
    await streamOpenAI(res, kind === 'noUsage' ? { ...reply, usage: null } : reply)
  }))
  return { baseUrl: `http://127.0.0.1:${port}${path}`, requests, pings, all, headers, state }
}
export const fakeZai = (answer: Script) => fakeOpenAI(answer)
export type FakeZai = Awaited<ReturnType<typeof fakeOpenAI>>

export type Role = 'coordinator' | 'researcher' | 'manager' | 'designer'
export const roleOf = (r: ModelRequest): Role => {
  const prompt = r.messages[0]!.content ?? ''
  return prompt.startsWith('You are the coordinator') ? 'coordinator' : prompt.startsWith('You are the Researcher') ? 'researcher' : prompt.startsWith('You are the Designer') ? 'designer' : 'manager'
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
/** The coordinator has a new turn after each step. How many steps the request of this turn has already had. */
export const stepsBefore = (r: ModelRequest): number => r.messages[1]!.content!.match(/^- \d+\. Step, because/gm)?.length ?? 0
/** What the coordinator does in its first turn, in the turn after the first step, and so on. The last list also serves every later turn. */
export const turns = (...all: (Reply | ((r: ModelRequest) => Reply | Promise<Reply>))[][]) => Array.from({ length: 12 }, (_, i) => (r: ModelRequest) => {
  const step = (all[stepsBefore(r)] ?? all.at(-1)!)[i] ?? { text: 'I have nothing more to say.' }
  return typeof step === 'function' ? step(r) : step
})
export interface Work { agent: string; title: string; instructions: string; files: { path: string; version: number }[] }
/** A task of a step. Files are written as "docs/a.md 1". */
export const work = (agent: string, title: string, files: string[] = [], instructions = `Do: ${title}.`): Work =>
  ({ agent, title, instructions, files: files.map(f => ({ path: f.slice(0, f.lastIndexOf(' ')), version: Number(f.slice(f.lastIndexOf(' ') + 1)) })) })
export const step = (...tasks: Work[]): Say => call('start_step', { reason: 'This is next.', tasks })
export const finish = (message = 'It is ready.'): Say => call('finish', { message })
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
  return { requests, connected, options, open: (url: string, more: FetchOptions = {}) => fetchPage(url, { ...options, ...more }), openFeed: (url: string, more: FetchOptions = {}) => fetchFeed(url, { ...options, ...more }) }
}
export type FakeWeb = Awaited<ReturnType<typeof fakeWeb>>

export const page = (html: string, type = 'text/html; charset=utf-8'): RequestListener => (_req, res) => { res.writeHead(200, { 'content-type': type }).end(html) }
