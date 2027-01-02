// The only way out for the tool of a plugin. It runs on Corpo's side, in the guard of this one container, and has no port: the
// connections come over the channel of the container. It takes only CONNECT to the exact hosts that the owner allowed.
import { createServer } from 'node:http'
import { connect as connectTo, isIP, type Socket } from 'node:net'
import { Duplex } from 'node:stream'
import { addressAllowed, GuardError, resolveChecked, systemResolver, type Resolver } from '@mainactordev/steward/net/address-guard'
import { LIMITS } from './box.ts'
import { frame, framesOf, KIND } from './frames.ts'
import { helloOf } from './hello.ts'

const IDLE_MS = 60_000

export interface ProxyParts {
  /** For tests: other names, and a local server behind an address that was checked. */
  resolver?: Resolver
  connect?: (address: string, port: number) => { host: string; port: number }
}
export interface ProxyOptions extends ProxyParts {
  /** As they stand in an address: small letters, without a port. */
  hosts: readonly string[]
  send(frame: Buffer): void
  /** One line for the owner, for each connection that was refused. */
  note(line: string): void
}

export function openProxy({ hosts, send, note, resolver = systemResolver, connect = (host, port) => ({ host, port }) }: ProxyOptions) {
  const allowed = new Map(hosts.map(h => [`${h}:443`, h]))
  const channels = new Map<number, Duplex>()
  let traffic = 0

  /** False when this call has used up its bytes. Then everything that is open ends, and nothing new opens until the next call. */
  function count(bytes: number): boolean {
    if (traffic > LIMITS.traffic) return false
    traffic += bytes
    if (traffic <= LIMITS.traffic) return true
    note(`The tool moved more than ${LIMITS.traffic / 1024 / 1024} MB in one call, so its connections were ended.`)
    for (const c of [...channels.values()]) c.destroy()
    return false
  }

  const server = createServer({ maxHeaderSize: 8 * 1024 }, (_req, res) => { res.writeHead(405).end() })
  server.on('clientError', (_e, socket) => socket.destroy())
  server.on('connect', (req, client: Duplex, head: Buffer) => {
    client.on('error', () => {})
    const refuse = (why: string) => {
      note(`Corpo refused a connection to ${JSON.stringify((req.url ?? '').slice(0, 200))}: ${why}.`)
      client.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\ncontent-length: 0\r\n\r\n')
    }
    // The text as it is. Nothing is parsed or changed before this check.
    const host = allowed.get(req.url ?? '')
    if (host === undefined) return refuse('this address is not allowed')
    void (async () => {
      const name = host.replace(/^\[|\]$/g, '')
      let address: string
      try { ({ address } = await resolveChecked(name, resolver, addressAllowed)) } catch (e) {
        return refuse(e instanceof GuardError && e.reason === 'blocked_address' ? 'it leads to a private address' : 'there is no address for this name')
      }
      if (client.destroyed) return
      // To the address that was checked. The name is not looked up again.
      const up = connectTo(connect(address, 443))
      up.setTimeout(IDLE_MS, () => up.destroy())
      up.on('error', () => client.destroy())
      up.on('close', () => client.destroy())
      client.on('close', () => up.destroy())
      up.on('connect', () => {
        client.write('HTTP/1.1 200 OK\r\n\r\n')
        firstWords(client, head, up, isIP(name) ? null : name, () => {
          note(`Corpo ended a connection to ${JSON.stringify(req.url)}: it did not start as a secure connection to this name.`)
          client.destroy()
        })
      })
    })()
  })

  return {
    /** Everything from the container that is not text of the program. */
    frame(kind: number, id: number, data: Buffer): void {
      const channel = channels.get(id)
      if (kind === KIND.open) {
        if (channel) { channel.destroy(); return }
        if (channels.size >= LIMITS.connections || traffic > LIMITS.traffic) return send(frame(KIND.close, id))
        const made = new Duplex({
          allowHalfOpen: true,
          read() {},
          write(chunk: Buffer, _encoding, done) {
            if (count(chunk.length)) for (const f of framesOf(KIND.data, id, chunk)) send(f)
            done()
          },
          final(done) { send(frame(KIND.end, id)); done() },
          destroy(_e, done) {
            if (channels.delete(id)) send(frame(KIND.close, id))
            done(null)
          },
        })
        made.on('error', () => {})
        channels.set(id, made)
        server.emit('connection', made)
      } else if (!channel || channel.readableEnded) return
      else if (kind === KIND.data) { if (count(data.length)) channel.push(Buffer.from(data)) }
      else if (kind === KIND.end) channel.push(null)
      else if (kind === KIND.close) channel.destroy()
    },
    newCall(): void { traffic = 0 },
    close(): void { for (const c of [...channels.values()]) c.destroy() },
  }
}

/** An allowed address often shares its server with others. The name in the start of the connection must be the allowed one too. */
function firstWords(client: Duplex, head: Buffer, up: Socket, name: string | null, refuse: () => void): void {
  let start = head
  const look = (): boolean => {
    const hello = helloOf(start)
    if (hello === undefined) return false
    client.off('data', more)
    if (hello === null || hello.name !== name) refuse()
    else {
      up.write(start)
      client.pipe(up)
      up.pipe(client)
    }
    return true
  }
  const more = (chunk: Buffer) => {
    start = Buffer.concat([start, chunk])
    look()
  }
  if (!look()) client.on('data', more)
}
