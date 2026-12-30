// The demo needs no page camera: the pictures of its two pages were taken before and lie next to them.
import { readFileSync } from 'node:fs'
import type { PageCamera, Shot } from '../src/camera.ts'
import type { Letter } from '../src/engine/designer.ts'

const read = (path: string): Buffer => readFileSync(new URL(path, import.meta.url))
export const demoPage = (letter: Letter): string => read(`./pages/direction-${letter.toLowerCase()}.html`).toString('utf8')

const shots = (letter: Letter): Shot[] => (['laptop', 'phone'] as const).map(view => {
  const png = read(`./pictures/${letter.toLowerCase()}-${view}.png`)
  return { view, png, width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
})

/** `pace` 1 takes two seconds, like a real camera. */
export function demoCamera(pace = 1): PageCamera {
  const since = new Map<string, number>()
  return {
    ask(id, html) {
      if (!since.has(id)) since.set(id, Date.now())
      if (Date.now() - since.get(id)! < 2000 * pace) return { state: 'working' }
      const page = html().toString('utf8')
      const letter = (['A', 'B'] as const).find(l => demoPage(l) === page)
      return letter ? { state: 'done', shots: shots(letter) } : { state: 'bad' }
    },
    drop: id => { since.delete(id) },
    keepOnly: () => {},
  }
}
