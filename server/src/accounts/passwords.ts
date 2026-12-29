// Argon2id through Node's own crypto, with the OWASP parameters, stored as a PHC string.
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto'

const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const
export const PASSWORD_MIN = 12
export const PASSWORD_MAX = 1024

/** Counts every Argon2 run, so that a test can prove what a sign-in costs. */
export const argon2Runs = { count: 0 }

interface Params { memory: number; passes: number; parallelism: number; tagLength: number }

function run(message: string, nonce: Buffer, p: Params): Promise<Buffer> {
  argon2Runs.count++
  return new Promise((resolve, reject) => {
    argon2('argon2id', { message, nonce, ...p }, (err, key) => { if (err) reject(err); else resolve(Buffer.from(key)) })
  })
}

const b64 = (b: Buffer): string => b.toString('base64').replace(/=+$/, '')
const PHC = /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,3}),p=(\d{1,3})\$([A-Za-z0-9+/]{11,64})\$([A-Za-z0-9+/]{22,128})$/

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(16)
  const tag = await run(plain, salt, PARAMS)
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(tag)}`
}

/** The parameters come from the stored text, so an older hash keeps working when the defaults change. */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const m = PHC.exec(stored)
  if (!m) return false
  const expected = Buffer.from(m[5]!, 'base64')
  const p: Params = { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: expected.length }
  // A changed row must not turn one sign-in into a hash of several gigabytes.
  if (p.memory < 8 * p.parallelism || p.memory > 262_144 || p.passes < 1 || p.passes > 10 || p.parallelism < 1 || p.parallelism > 16) return false
  return timingSafeEqual(await run(plain, Buffer.from(m[4]!, 'base64'), p), expected)
}
