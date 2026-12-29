import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAX_PATH = 300
/** Content younger than this is never cleaned up: its record may still be on the way. */
const KEEP_MS = 60 * 60_000

/** The normalised name of a file in a project, or the reason it is refused. It is a name in the database, never a path on disk. */
export function projectPath(input: string): { path: string } | { refused: string } {
  if (input.includes('\0')) return { refused: 'the path holds a NUL byte' }
  const path = input.normalize('NFC').replaceAll('\\', '/')
  if (path.length > MAX_PATH || input.length > MAX_PATH) return { refused: `the path is longer than ${MAX_PATH} characters` }
  if (path.startsWith('/') || /^[a-z]:/i.test(path)) return { refused: 'the path must be relative to the project' }
  const parts = path.split('/').filter(p => p !== '' && p !== '.')
  if (parts.includes('..')) return { refused: 'the path must not hold ".."' }
  if (parts.length === 0) return { refused: 'the path is empty' }
  return { path: parts.join('/') }
}

export interface FileStore {
  /** Saves the content safely on disk and returns its checksum. */
  put(content: Buffer): string
  get(sha256: string): Buffer
  /** Removes content older than an hour that `isKnown` denies. Returns how many files went. */
  cleanUp(isKnown: (sha256: string) => boolean): number
}

export function openFileStore(dir: string, now: () => number): FileStore {
  mkdirSync(dir, { recursive: true })
  return {
    put(content) {
      const sha256 = createHash('sha256').update(content).digest('hex')
      const temp = join(dir, `${randomUUID()}.tmp`)
      try {
        const fd = openSync(temp, 'wx')
        try {
          writeFileSync(fd, content)
          fsyncSync(fd)
        } finally { closeSync(fd) }
        const at = now() / 1000
        utimesSync(temp, at, at)
        // Also when the content is already there: the rename makes it young again, so a cleanup leaves it alone.
        renameSync(temp, join(dir, sha256))
      } catch (e) {
        rmSync(temp, { force: true })
        throw e
      }
      const folder = openSync(dir, 'r')
      try { fsyncSync(folder) } finally { closeSync(folder) }
      return sha256
    },
    get: sha256 => readFileSync(join(dir, sha256)),
    cleanUp(isKnown) {
      let removed = 0
      for (const name of readdirSync(dir)) {
        const isContent = /^[0-9a-f]{64}$/.test(name)
        if (!isContent && !name.endsWith('.tmp')) continue
        if (now() - statSync(join(dir, name)).mtimeMs < KEEP_MS) continue
        if (isContent && isKnown(name)) continue
        rmSync(join(dir, name), { force: true })
        removed++
      }
      return removed
    },
  }
}
