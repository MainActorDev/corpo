// Runs inside the container, in front of the program of the plugin. It carries the connections to 127.0.0.1:3128 over the one
// channel that the container has, next to what the program reads and writes. The program could change all of it, so it decides
// nothing: every rule is at the other end, in proxy.ts. The form of a piece is in frames.ts.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'

const [TEXT, OPEN, DATA, END, CLOSE] = [0, 1, 2, 3, 4]
const send = (kind, id, data = Buffer.alloc(0)) => {
  const head = Buffer.alloc(9)
  head.writeUInt8(kind, 0)
  head.writeUInt32BE(id, 1)
  head.writeUInt32BE(data.length, 5)
  process.stdout.write(Buffer.concat([head, data]))
}
const sockets = new Map()
let last = 0
const server = createServer({ allowHalfOpen: true }, socket => {
  const id = ++last
  sockets.set(id, socket)
  send(OPEN, id)
  socket.on('data', data => send(DATA, id, data))
  socket.on('end', () => send(END, id))
  socket.on('error', () => {})
  socket.on('close', () => { if (sockets.delete(id)) send(CLOSE, id) })
})
await new Promise(done => server.listen(3128, '127.0.0.1', done))

const program = spawn(process.execPath, [process.argv[1]], { stdio: ['pipe', 'pipe', 'inherit'] })
program.stdin.on('error', () => {})
program.stdout.on('data', data => send(TEXT, 0, data))
program.on('close', (code, signal) => process.exit(signal === 'SIGKILL' ? 137 : code ?? 1))

let rest = Buffer.alloc(0)
process.stdin.on('data', data => {
  rest = Buffer.concat([rest, data])
  while (rest.length >= 9 && rest.length >= 9 + rest.readUInt32BE(5)) {
    const [kind, id, end] = [rest.readUInt8(0), rest.readUInt32BE(1), 9 + rest.readUInt32BE(5)]
    const piece = rest.subarray(9, end)
    rest = rest.subarray(end)
    const socket = sockets.get(id)
    if (kind === TEXT) program.stdin.write(piece)
    else if (kind === DATA) socket?.write(piece)
    else if (kind === END) socket?.end()
    else if (kind === CLOSE && sockets.delete(id)) socket.destroySoon()
  }
})
