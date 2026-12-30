// PNG pictures: making a tiny one, and making sure that a file from outside really is one.
import { crc32, deflateSync, inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

type Colour = readonly [number, number, number]
/** A picture in one colour. */
export const plainPng = (width: number, height: number, colour: Colour): Buffer => stripedPng(width, height, [colour])

/** A picture with upright stripes of the same width, from left to right. */
export function stripedPng(width: number, height: number, colours: readonly Colour[]): Buffer {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 2, 0, 0, 0], 8)
  const line = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) line.set(colours[Math.floor(x * colours.length / width)]!, 1 + x * 3)
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array<Buffer>(height).fill(line)))), chunk('IEND', Buffer.alloc(0))])
}

/** Bytes for each point by the colour type of the picture. Only the types that a browser writes. */
const BYTES: Record<number, number> = { 0: 1, 2: 3, 6: 4 }

/**
 * True when all of the file is one whole picture of exactly this size. It is unpacked to the end, but never to more than
 * the size allows, so a small file cannot grow into a huge one.
 */
export function isPng(file: Buffer, width: number, height: number): boolean {
  if (file.length < 57 || !file.subarray(0, 8).equals(SIGNATURE)) return false
  let at = 8
  let raw = 0
  let last = ''
  const parts: Buffer[] = []
  while (last !== 'IEND' && at + 12 <= file.length) {
    const end = at + 12 + file.readUInt32BE(at)
    if (end > file.length || crc32(file.subarray(at + 4, end - 4)) !== file.readUInt32BE(end - 4)) return false
    const type = file.toString('latin1', at + 4, at + 8)
    const data = file.subarray(at + 8, end - 4)
    if ((last === '') !== (type === 'IHDR')) return false
    if (type === 'IHDR') {
      const bytes = BYTES[data[9] ?? 9]
      if (data.length !== 13 || data.readUInt32BE(0) !== width || data.readUInt32BE(4) !== height || data[8] !== 8 || !bytes || data[12] !== 0) return false
      raw = height * (1 + width * bytes)
    }
    if (type === 'IDAT') parts.push(data)
    at = end
    last = type
  }
  if (last !== 'IEND' || at !== file.length) return false
  try { return inflateSync(Buffer.concat(parts), { maxOutputLength: raw }).length === raw } catch { return false }
}
