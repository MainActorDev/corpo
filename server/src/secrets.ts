import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { Refusal } from './refusal.ts'

const KEY_BYTES = 32

/** Encrypts small secrets for the database (AES-256-GCM). The key lives in a file outside the database. */
export interface Vault {
  /** `purpose` is bound to the result: a value sealed for one purpose does not open for another. */
  seal(purpose: string, secret: Buffer): string
  /** Throws when the text was changed, or was sealed with another key or for another purpose. */
  open(purpose: string, sealed: string): Buffer
}

/** Reads the master key, or makes it when `mayCreate` says that nothing was sealed with an older one. */
export function openVault(keyFile: string, mayCreate: boolean): Vault {
  if (!existsSync(keyFile)) {
    if (!mayCreate) throw new Refusal(`The master key is missing: ${keyFile}. The account cannot be read without it. Put your copy of the file back.`)
    makeKey(keyFile)
  }
  const key = readFileSync(keyFile)
  if (key.length !== KEY_BYTES) throw new Refusal(`The master key is damaged: ${keyFile} must hold exactly ${KEY_BYTES} bytes. Put your copy of the file back.`)
  return {
    seal(purpose, secret) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(purpose))
      const body = Buffer.concat([cipher.update(secret), cipher.final()])
      return ['v1', ...[iv, cipher.getAuthTag(), body].map(b => b.toString('base64url'))].join('.')
    },
    open(purpose, sealed) {
      const [version, iv, tag, body] = sealed.split('.')
      if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('This is not a sealed value.')
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 })
        .setAAD(Buffer.from(purpose)).setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()])
    },
  }
}

/** Written under another name first, so a crash never leaves half a key. */
function makeKey(keyFile: string): void {
  mkdirSync(dirname(keyFile), { recursive: true })
  const temp = `${keyFile}.new`
  rmSync(temp, { force: true })
  const fd = openSync(temp, 'wx', 0o600)
  try {
    writeFileSync(fd, randomBytes(KEY_BYTES))
    fsyncSync(fd)
  } finally { closeSync(fd) }
  renameSync(temp, keyFile)
}
