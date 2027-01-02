// The only way out for a tool, without any container: the exact host and port, the address behind the name, the name in the start of
// the secure connection, and the limits. The far side is a server on this machine.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer as createPlainServer, type AddressInfo, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Duplex } from 'node:stream'
import { connect as connectTls, createServer, type TLSSocket } from 'node:tls'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { frame, frameReader, framesOf, KIND } from '../src/plugins/tools/frames.ts'
import { helloOf } from '../src/plugins/tools/hello.ts'
import { openProxy } from '../src/plugins/tools/proxy.ts'

let server: Server
let port = 0
const names: (string | false)[] = []
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'corpo-cert-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=corpo-test', '-keyout', join(dir, 'key'), '-out', join(dir, 'cert')], { stdio: 'ignore' })
  // Answers with the name that it was asked for, and gives back what comes after it.
  server = createServer({ key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert')) }, s => {
    names.push(s.servername!)
    s.on('error', () => {})
    s.write(`hello ${s.servername}\n`)
    s.pipe(s)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
})
afterAll(() => { server.close() })

const PUBLIC = '93.184.215.14'
function make(hosts: string[], addresses: Record<string, string[]> = {}) {
  const notes: string[] = []
  const connected: string[] = []
  const ends = new Map<number, Duplex>()
  const asked: string[] = []
  const proxy = openProxy({
    hosts, note: line => notes.push(line),
    send: f => read(f),
    resolver: async host => {
      asked.push(host)
      const list = addresses[host]
      if (!list) throw new Error('ENOTFOUND')
      // One after the other, so that a second question would get another answer.
      return [{ address: list.length > 1 ? list.shift()! : list[0]!, family: 4 }]
    },
    connect: (address, to) => { connected.push(`${address}:${to}`); return { host: '127.0.0.1', port } },
  })
  const read = frameReader((kind, id, data) => {
    const end = ends.get(id)
    if (kind === KIND.data) end?.push(Buffer.from(data))
    if (kind === KIND.end) end?.push(null)
    if (kind === KIND.close) end?.destroy()
  })
  let last = 0
  /** What a program in the container has when it connects to 127.0.0.1:3128. */
  const channel = (): Duplex => {
    const id = ++last
    const d = new Duplex({
      read() {}, write(chunk: Buffer, _e, done) { for (const f of framesOf(KIND.data, id, chunk)) proxy.frame(KIND.data, id, f.subarray(9)); done() },
      final(done) { proxy.frame(KIND.end, id, Buffer.alloc(0)); done() }, destroy(_e, done) { proxy.frame(KIND.close, id, Buffer.alloc(0)); done(null) },
    })
    d.on('error', () => {})
    ends.set(id, d)
    proxy.frame(KIND.open, id, Buffer.alloc(0))
    return d
  }
  /** The first line of the answer, and the connection behind it. */
  const connect = async (target: string, method = 'CONNECT') => {
    const d = channel()
    const answer = new Promise<string>(resolve => { d.once('data', (b: Buffer) => resolve(b.toString().split('\r\n')[0]!)); d.once('close', () => resolve('closed')) })
    d.write(`${method} ${target} HTTP/1.1\r\nhost: ${target}\r\n\r\n`)
    return { d, line: await answer }
  }
  /** The first line from the far side, or how it ended. */
  const secure = (d: Duplex, servername: string) => new Promise<[string, TLSSocket]>(resolve => {
    const s: TLSSocket = connectTls({ socket: d, rejectUnauthorized: false, ...(servername ? { servername } : {}) })
    s.once('data', (b: Buffer) => resolve([b.toString().trim(), s]))
    s.on('error', () => resolve(['failed', s]))
    s.on('close', () => resolve(['failed', s]))
  })
  return { proxy, notes, connected, asked, connect, secure, channel }
}
const OK = 'HTTP/1.1 200 OK'
const NO = 'HTTP/1.1 403 Forbidden'

describe('the proxy', () => {
  it('leads to the address that it checked, of an allowed host', async () => {
    const p = make(['api.example.com'], { 'api.example.com': [PUBLIC, '127.0.0.1'] })
    const { d, line } = await p.connect('api.example.com:443')
    expect([line, (await p.secure(d, 'api.example.com'))[0], p.connected, p.asked]).toEqual([OK, 'hello api.example.com', [`${PUBLIC}:443`], ['api.example.com']])
    // The name leads inwards now.
    expect([(await p.connect('api.example.com:443')).line, p.connected.length]).toEqual([NO, 1])
    expect(p.notes).toEqual(['Corpo refused a connection to "api.example.com:443": it leads to a private address.'])
    p.proxy.close()
  })

  it.each(['www.api.example.com:443', 'api.example.com:80', 'api.example.com:4430', 'api.example.com', 'API.example.com:443', 'api.example.com.:443', 'api.example.com:443@127.0.0.1:80', 'api.example.com%00.evil.test:443', '127.0.0.1:443', '[::1]:443', '93.184.215.14:443', 'localhost:443', '169.254.169.254:80'])('refuses %s without looking anything up', async target => {
    const p = make(['api.example.com'], { 'api.example.com': [PUBLIC] })
    expect([(await p.connect(target)).line, p.asked, p.connected]).toEqual([NO, [], []])
  })

  it.each(['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '169.254.169.254', '100.100.100.200', '0.0.0.0'])('refuses an allowed name that leads to %s', async address => {
    const p = make(['in.example', address], { 'in.example': [address] })
    expect([(await p.connect('in.example:443')).line, (await p.connect(`${address}:443`)).line, p.connected]).toEqual([NO, NO, []])
  })

  it('takes only CONNECT', async () => {
    const p = make(['api.example.com'], { 'api.example.com': [PUBLIC] })
    expect([(await p.connect('http://api.example.com/', 'GET')).line, (await p.connect('api.example.com:443', 'POST')).line, p.connected]).toEqual(['HTTP/1.1 405 Method Not Allowed', 'closed', []])
  })

  it('ends a connection that starts with another name, with none, or not as a secure one, and the far side gets nothing of it', async () => {
    const p = make(['api.example.com'], { 'api.example.com': [PUBLIC] })
    names.length = 0
    for (const name of ['other.example.com', '']) {
      const { d, line } = await p.connect('api.example.com:443')
      expect([line, (await p.secure(d, name))[0]]).toEqual([OK, 'failed'])
    }
    const { d } = await p.connect('api.example.com:443')
    const closed = new Promise(done => d.once('close', done))
    d.write('GET / HTTP/1.1\r\nhost: other.example.com\r\n\r\n')
    await closed
    expect(names).toEqual([])
    expect(p.notes).toEqual(Array(3).fill('Corpo ended a connection to "api.example.com:443": it did not start as a secure connection to this name.'))
  })

  it('has 20 connections at once and 20 MB for a call', async () => {
    const p = make(['api.example.com'], { 'api.example.com': [PUBLIC] })
    const all = Array.from({ length: 21 }, () => p.channel())
    expect(all.map(d => d.destroyed)).toEqual([...Array(20).fill(false), true])
    all[0]!.destroy()
    const { d, line } = await p.connect('api.example.com:443')
    expect(line).toBe(OK)
    const [, s] = await p.secure(d, 'api.example.com')
    const ended = new Promise(done => s.once('close', done))
    s.on('data', () => {})
    const piece = Buffer.alloc(1024 * 1024)
    for (let i = 0; i < 25 && !s.destroyed; i++) { s.write(piece); await new Promise(r => setTimeout(r, 5)) }
    await ended
    expect(p.notes).toEqual(['The tool moved more than 20 MB in one call, so its connections were ended.'])
    expect(all.every(x => x.destroyed)).toBe(true)
    expect(p.channel().destroyed).toBe(true)
    p.proxy.newCall()
    expect((await p.connect('api.example.com:443')).line).toBe(OK)
    p.proxy.close()
  })
})

describe('the start of a secure connection', () => {
  const hello = async (servername?: string): Promise<Buffer> => {
    const got = new Promise<Buffer>(resolve => {
      const s = createPlainServer(c => { c.on('error', () => {}); c.once('data', d => { resolve(d); c.destroy(); s.close() }) }).listen(0, '127.0.0.1', () => {
        connectTls({ port: (s.address() as AddressInfo).port, host: '127.0.0.1', ...(servername ? { servername } : {}) }).on('error', () => {})
      })
    })
    return got
  }
  it('is read in any pieces, also over several records', async () => {
    const all = await hello('api.example.com')
    for (let i = 0; i < all.length; i += 7) expect(helloOf(all.subarray(0, i))).toBeUndefined()
    expect(helloOf(all)).toEqual({ name: 'api.example.com' })
    const body = all.subarray(5)
    const record = (b: Buffer) => Buffer.concat([Buffer.from([22, 3, 1, b.length >> 8, b.length & 255]), b])
    expect(helloOf(Buffer.concat([record(body.subarray(0, 3)), record(body.subarray(3, 90)), record(body.subarray(90))]))).toEqual({ name: 'api.example.com' })
    expect(helloOf(await hello())).toEqual({ name: null })
  })
  it('is refused when it cannot be read with certainty', async () => {
    const all = await hello('api.example.com')
    const other = (at: number, value: number) => { const b = Buffer.from(all); b[at] = value; return b }
    expect([helloOf(Buffer.from('GET / HTTP/1.1')), helloOf(other(0, 23)), helloOf(other(1, 2)), helloOf(other(5, 2)), helloOf(other(6, 255)), helloOf(other(43, 250))]).toEqual([null, null, null, null, null, null])
  })
})

it('a piece of the channel that is no piece ends the reading', () => {
  const got: [number, number, string][] = []
  const read = frameReader((kind, id, data) => { got.push([kind, id, data.toString()]) })
  const all = Buffer.concat([frame(KIND.text, 0, Buffer.from('ab')), frame(KIND.open, 7)])
  for (const byte of all) expect(read(Buffer.from([byte]))).toBe(true)
  expect(got).toEqual([[0, 0, 'ab'], [1, 7, '']])
  expect(read(Buffer.from([5, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false)
  expect(frameReader(() => {})(Buffer.from([0, 0, 0, 0, 0, 255, 0, 0, 0]))).toBe(false)
})
