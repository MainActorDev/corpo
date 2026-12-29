// Authenticator codes (RFC 6238, SHA-1, 6 digits, 30 seconds) and backup codes.
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'

const STEP_MS = 30_000
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BACKUP_LENGTH = 16
const BACKUP = new RegExp(`^[A-Z2-7]{${BACKUP_LENGTH}}$`)

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex')

export const timeStep = (at: number): number => Math.floor(at / STEP_MS)

export function codeAt(key: Buffer, step: number, digits = 6): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', key).update(counter).digest()
  const offset = mac[mac.length - 1]! & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0')
}

/** The time step this code belongs to: now, one before or one after. Steps up to `lastStep` are used up. */
export function matchCode(key: Buffer, code: string, at: number, lastStep: number): number | undefined {
  if (!/^\d{6}$/.test(code)) return undefined
  const now = timeStep(at)
  return [now - 1, now, now + 1].find(step => step > lastStep && timingSafeEqual(Buffer.from(codeAt(key, step)), Buffer.from(code)))
}

export function base32(bytes: Buffer): string {
  const bits = [...bytes].map(b => b.toString(2).padStart(8, '0')).join('')
  return (bits.match(/.{1,5}/g) ?? []).map(chunk => ALPHABET[parseInt(chunk.padEnd(5, '0'), 2)]).join('')
}

export function otpauthLink(name: string, key: Buffer): string {
  const query = new URLSearchParams({ secret: base32(key), issuer: 'Corpo', algorithm: 'SHA1', digits: '6', period: '30' })
  return `otpauth://totp/Corpo:${encodeURIComponent(name)}?${query}`
}

/** 80 random bits, shown as ABCD-EFGH-IJKL-MNOP. That is enough to store a plain SHA-256 of it. */
export function newBackupCode(): string {
  return Array.from({ length: BACKUP_LENGTH }, (_, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[randomInt(32)]).join('')
}

/** What people type: spaces, dashes and small letters do not matter. */
export const cleanCode = (typed: string): string => typed.replace(/[\s-]/g, '').toUpperCase()

export const isBackupCode = (clean: string): boolean => BACKUP.test(clean)
