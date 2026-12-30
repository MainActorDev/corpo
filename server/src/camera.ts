// The app's side of the page camera: a folder with pages that go in and pictures that come out. The camera shows pages that
// nobody checked, so nothing in "out" is trusted: names are ours, links are not followed, and a picture must be a picture.
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pictureOf, TALLEST, VIEWS, type View } from '../../camera/pages.ts'
import { isPng } from './png.ts'

export interface Shot { view: View; png: Buffer; width: number; height: number }
/** "off": there was no sign of life for a while. "slow": the page took too long. "bad": what came back cannot be used. */
export type ShotAnswer = { state: 'working' | 'off' | 'slow' | 'bad' } | { state: 'done'; shots: Shot[] }

export interface PageCamera {
  /** Asked again and again until there is an answer. The same id never makes a second job. */
  ask(id: string, html: () => Buffer): ShotAnswer
  /** Forgets the job. */
  drop(id: string): void
  /** Forgets every job that is not in here. */
  keepOnly(ids: ReadonlySet<string>): void
}

export interface CameraTimes {
  /** Without a new sign of life for this long, the camera does not run. */
  silentMs: number
  /** Longer than this no page can take, also when others are before it. */
  jobMs: number
}
const TIMES: CameraTimes = { silentMs: 20_000, jobMs: 5 * 60_000 }

const MAX_PICTURE = 12 * 1024 * 1024
const MAX_REPORT = 1000

/** The content of a real file that is not too large, or nothing. A link, a folder or a pipe is never opened for reading. */
function readPlain(path: string, max: number): Buffer | undefined {
  let fd: number
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK) } catch { return undefined }
  try {
    const stat = fstatSync(fd)
    const { size } = stat
    if (!stat.isFile() || size > max) return undefined
    // Never more than was checked, also when the file grows meanwhile.
    const content = Buffer.alloc(size)
    let at = 0
    while (at < size) {
      const n = readSync(fd, content, at, size - at, at)
      if (n === 0) return undefined
      at += n
    }
    return content
  } catch { return undefined } finally { closeSync(fd) }
}
const isThere = (path: string): boolean => { try { lstatSync(path); return true } catch { return false } }
/** The folder itself, and not a link that leads somewhere else. */
const isFolder = (path: string): boolean => { try { return lstatSync(path).isDirectory() } catch { return false } }

export function folderCamera(dir: string, times: Partial<CameraTimes> = {}, now: () => number = Date.now): PageCamera {
  const { silentMs, jobMs } = { ...TIMES, ...times }
  const [IN, OUT] = [join(dir, 'in'), join(dir, 'out')]
  const asked = new Map<string, number>()
  /** The last sign of life and when it was seen here. The clock of the camera does not matter. */
  let sign: { text: string; at: number } | undefined

  const remove = (path: string) => rmSync(path, { force: true, recursive: true })

  function isAlive(): boolean {
    const text = readPlain(join(OUT, 'alive'), MAX_REPORT)?.toString('latin1') ?? ''
    // The first look only starts the clock: a camera that just died leaves its last sign behind.
    if (!sign || (text !== '' && text !== sign.text)) sign = { text, at: now() }
    return now() - sign.at < silentMs
  }

  function pictures(id: string, report: Buffer): ShotAnswer {
    let said: { ok?: unknown; why?: unknown; heights?: Partial<Record<View, unknown>> }
    try { said = Object(JSON.parse(report.toString('utf8'))) as typeof said } catch { return { state: 'bad' } }
    if (said.ok !== true) return { state: said.why === 'slow' ? 'slow' : 'bad' }
    const shots: Shot[] = []
    for (const view of ['laptop', 'phone'] as const) {
      const tall = Object(said.heights)[view] as unknown
      if (!Number.isInteger(tall) || (tall as number) < VIEWS[view].least || (tall as number) > TALLEST) return { state: 'bad' }
      const { width, height } = pictureOf(view, tall as number)
      const png = readPlain(join(OUT, `${id}-${view}.png`), MAX_PICTURE)
      if (!png || !isPng(png, width, height)) return { state: 'bad' }
      shots.push({ view, png, width, height })
    }
    return { state: 'done', shots }
  }

  return {
    ask(id, html) {
      // Problems with this folder are problems of the camera, not of the database, so none of them leaves here.
      try {
        mkdirSync(IN, { recursive: true })
        mkdirSync(OUT, { recursive: true })
        if (!isFolder(IN) || !isFolder(OUT)) return { state: 'bad' }
        const reportPath = join(OUT, `${id}.json`)
        if (isThere(reportPath)) {
          const report = readPlain(reportPath, MAX_REPORT)
          return report ? pictures(id, report) : { state: 'bad' }
        }
        if (!asked.has(id)) {
          const page = join(IN, `${id}.html`)
          if (!isThere(page)) {
            writeFileSync(`${page}.tmp`, html())
            renameSync(`${page}.tmp`, page)
          }
          // Time that passed while this server was off is not the camera's.
          asked.set(id, now())
        }
        if (!isAlive()) return { state: 'off' }
        return { state: now() - asked.get(id)! > jobMs ? 'slow' : 'working' }
      } catch { return { state: 'off' } }
    },

    drop(id) {
      asked.delete(id)
      // With the last job the clock stops, so the next one gives the camera its full time again.
      if (asked.size === 0) sign = undefined
      // The page first: without it the camera does not start again.
      try { for (const path of [join(IN, `${id}.html`), join(OUT, `${id}.json`), ...(['laptop', 'phone'] as const).map(v => join(OUT, `${id}-${v}.png`))]) remove(path) } catch { /* left for the next start */ }
    },

    keepOnly(ids) {
      try {
        mkdirSync(IN, { recursive: true })
        mkdirSync(OUT, { recursive: true })
        if (!isFolder(IN) || !isFolder(OUT)) return
        for (const folder of [IN, OUT]) {
          for (const name of readdirSync(folder)) {
            if (name === 'alive' || name === '.alive.tmp' || [...ids].some(id => name.startsWith(id))) continue
            remove(join(folder, name))
          }
        }
      } catch { /* nothing depends on it */ }
    },
  }
}
