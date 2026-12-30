// A stand-in for the camera container: the same folder, the same files, pictures in one colour. It counts what it was asked.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pictureOf, type Report, type View } from '../../../camera/pages.ts'
import { plainPng } from '../../src/png.ts'

const VIEWS: View[] = ['laptop', 'phone']
const HEIGHTS = { laptop: 1800, phone: 3000 }
const colours = { a: [200, 40, 40], b: [40, 40, 200] } as const

const made = new Map<string, Buffer>()
export function shot(view: View, letter: 'a' | 'b'): Buffer {
  const { width, height } = pictureOf(view, HEIGHTS[view])
  const key = view + letter
  if (!made.has(key)) made.set(key, plainPng(width, height, colours[letter]))
  return made.get(key)!
}
export const heights = { laptop: pictureOf('laptop', HEIGHTS.laptop).pageHeight, phone: pictureOf('phone', HEIGHTS.phone).pageHeight }

export type Work = (id: string, put: (name: string, content: string | Buffer) => void) => void
/** What the real camera does with a good page. */
export const goodWork: Work = (id, put) => {
  for (const v of VIEWS) put(`${id}-${v}.png`, shot(v, id.endsWith('a') ? 'a' : 'b'))
  put(`${id}.json`, JSON.stringify({ ok: true, heights } satisfies Report))
}

export function fakeCamera(dataDir: string, work: Work = goodWork) {
  const [IN, OUT] = [join(dataDir, 'camera/in'), join(dataDir, 'camera/out')]
  for (const d of [IN, OUT]) mkdirSync(d, { recursive: true })
  /** Each page that came, once for each time it appeared. */
  const jobs: { id: string; html: string }[] = []
  const state = { work, on: true, beats: 0 }
  const put = (name: string, content: string | Buffer) => {
    writeFileSync(join(OUT, `.${name}.tmp`), content)
    renameSync(join(OUT, `.${name}.tmp`), join(OUT, name))
  }
  const seen = new Set<string>()
  const timer = setInterval(() => {
    if (!state.on) return
    put('alive', String(state.beats++))
    const ids = readdirSync(IN).filter(n => n.endsWith('.html')).map(n => n.slice(0, -5))
    for (const id of seen) if (!ids.includes(id)) seen.delete(id)
    for (const id of ids) {
      if (seen.has(id) || existsSync(join(OUT, `${id}.json`))) continue
      seen.add(id)
      jobs.push({ id, html: readFileSync(join(IN, `${id}.html`), 'utf8') })
      state.work(id, put)
    }
  }, 20)
  return { jobs, state, IN, OUT, close: () => clearInterval(timer) }
}
export type FakeCamera = ReturnType<typeof fakeCamera>
