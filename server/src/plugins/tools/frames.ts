// One channel for several streams: what the program of a plugin reads and writes, and its connections. Each piece has nine bytes in
// front: the kind, the number of the connection, and the length. inside.js speaks the same.

export const KIND = { text: 0, open: 1, data: 2, end: 3, close: 4 } as const
const HEAD = 9
/** Longer ones are cut in parts here, and refused when they come from the container. */
const LONGEST = 64 * 1024

export function frame(kind: number, id: number, data: Buffer = Buffer.alloc(0)): Buffer {
  const head = Buffer.alloc(HEAD)
  head.writeUInt8(kind, 0)
  head.writeUInt32BE(id, 1)
  head.writeUInt32BE(data.length, 5)
  return Buffer.concat([head, data])
}
export function* framesOf(kind: number, id: number, data: Buffer): Generator<Buffer> {
  for (let at = 0; at < data.length; at += LONGEST) yield frame(kind, id, data.subarray(at, at + LONGEST))
}

/** Gives each whole piece on. Returns false when what comes is no piece at all: then nothing after it can be trusted. */
export function frameReader(onFrame: (kind: number, id: number, data: Buffer) => void): (chunk: Buffer) => boolean {
  let rest: Buffer = Buffer.alloc(0)
  return chunk => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk
    while (rest.length >= HEAD) {
      const length = rest.readUInt32BE(5)
      if (rest.readUInt8(0) > KIND.close || length > LONGEST) return false
      if (rest.length < HEAD + length) break
      const [kind, id, data] = [rest.readUInt8(0), rest.readUInt32BE(1), rest.subarray(HEAD, HEAD + length)]
      rest = rest.subarray(HEAD + length)
      onFrame(kind, id, data)
    }
    return true
  }
}
