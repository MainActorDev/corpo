// The name in the first message of a TLS connection. It is sent before anything is secret.

const LONGEST = 32 * 1024

/** Undefined: more bytes are needed. Null: this is no start of a TLS connection, or it cannot be read with certainty. */
export function helloOf(bytes: Buffer): { name: string | null } | null | undefined {
  // The message can be spread over several records.
  const parts: Buffer[] = []
  for (let at = 0; ;) {
    const hello = Buffer.concat(parts)
    if (hello.length >= 4) {
      const end = 4 + hello.readUIntBE(1, 3)
      if (hello[0] !== 1 || end > LONGEST) return null
      if (hello.length >= end) return read(hello.subarray(4, end))
    }
    if (bytes.length > 2 * LONGEST) return null
    if (bytes.length > at && bytes[at] !== 22) return null
    if (bytes.length < at + 5) return undefined
    const length = bytes.readUInt16BE(at + 3)
    if (bytes[at + 1] !== 3 || length === 0 || length > 16 * 1024) return null
    if (bytes.length < at + 5 + length) return undefined
    parts.push(bytes.subarray(at + 5, at + 5 + length))
    at += 5 + length
  }
}

function read(b: Buffer): { name: string | null } | null {
  try {
    let at = 34
    at += 1 + b.readUInt8(at)
    at += 2 + b.readUInt16BE(at)
    at += 1 + b.readUInt8(at)
    if (at === b.length) return { name: null }
    if (at + 2 + b.readUInt16BE(at) !== b.length) return null
    at += 2
    let name: string | null = null
    while (at < b.length) {
      const [type, length] = [b.readUInt16BE(at), b.readUInt16BE(at + 2)]
      at += 4
      if (at + length > b.length) return null
      if (type === 0) {
        const e = b.subarray(at, at + length)
        // Exactly one name. With two, this end and the far end could each look at another one.
        if (name !== null || e.readUInt16BE(0) !== length - 2 || e.readUInt8(2) !== 0 || e.readUInt16BE(3) !== length - 5) return null
        name = e.subarray(5).toString('latin1')
      }
      at += length
    }
    return { name }
  } catch { return null }
}
