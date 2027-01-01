// Where the sketch is. The address holds the design, the screen and the theme: #/a/large?theme=light
// A page that is no screen of the list keeps the sample it was opened with: #/a/company/researcher?scene=large
import { createWebHashHistory, type RouterHistory } from 'vue-router'
import { nextTick, ref, watch } from 'vue'
import { dark, setDark } from '@web/state/theme'
import { forgetTyped } from '@web/state/sending'
import { scenes, type Scene } from './data.ts'
import { resetServer } from './server.ts'

export type Design = 'a' | 'b'
export const design = ref<Design>('a')
export const scene = ref<Scene>('busy')
/** Goes up when the bar opens a screen. The app starts again then, with fresh sample data. */
export const fresh = ref(0)

interface Screen { id: Scene, name: string, scene: Scene, at: () => string, note?: string }
const home = (id: Scene, name: string, note?: string): Screen => ({ id, name, scene: id, at: () => '/', ...note ? { note } : {} })
export const screens: readonly Screen[] = [
  home('busy', 'A normal morning'),
  home('calm', 'Nothing open, nothing runs'),
  home('large', 'A large company', '30 agents, 12 projects, 200 tasks.'),
  home('new', 'A new Corpo'),
  home('first-day', 'The first day'),
  home('over', 'The limit of the day is reached'),
  home('no-price', 'The cost of one model is not known'),
  home('no-price-all', 'No cost is known at all'),
  home('away', 'The server cannot be reached', 'The server goes away one second after the page opens.'),
  home('longest', 'The longest names'),
]

interface Place { design: Design, scene: Scene, app: string, light: boolean }
function read(address: string): Place {
  const [path = '', query = ''] = address.split('?')
  const q = new URLSearchParams(query)
  const light = q.get('theme') === 'light'
  const named = scenes.find(s => s === q.get('scene')) ?? 'busy'
  q.delete('theme')
  q.delete('scene')
  const m = /^\/([ab])(\/.*)?$/.exec(path)
  const d = (m?.[1] ?? 'a') as Design
  const rest = m?.[2] ?? '/'
  const s = screens.find(x => `/${x.id}` === rest)
  return s ? { design: d, scene: s.scene, app: s.at(), light } : { design: d, scene: named, app: rest + (q.size ? `?${q}` : ''), light }
}
export const screenAt = (app: string, sc = scene.value): Screen | undefined => screens.find(s => s.scene === sc && s.at() === app)
function write(app: string, d = design.value, sc = scene.value, light = !dark.value): string {
  const s = screenAt(app, sc)
  const at = s ? `/${s.id}` : app
  const more = [...!s && sc !== 'busy' ? [`scene=${sc}`] : [], ...light ? ['theme=light'] : []].join('&')
  return `/${d}${at}${more ? `${at.includes('?') ? '&' : '?'}${more}` : ''}`
}

/** Before the router hears of it, so that every part of the page knows the design and the sample. */
function follow() {
  const to = read(location.hash.slice(1))
  design.value = to.design
  if (dark.value === to.light) setDark(!to.light)
  if (scene.value !== to.scene) startWith(to.scene)
}
function startWith(s: Scene) {
  forgetTyped()
  scene.value = s
  resetServer(s)
}
export function startAt() {
  follow()
  startWith(scene.value)
}
window.addEventListener('popstate', follow)
// A link of the sketch that is typed into the address line.
window.addEventListener('hashchange', follow)

const inner = createWebHashHistory()
const toApp = (address: string) => read(address).app
export const history: RouterHistory = {
  base: inner.base,
  get location() { return toApp(inner.location) },
  get state() { return inner.state },
  push: (to, data) => inner.push(write(to), data),
  replace: (to, data) => inner.replace(write(to), data),
  go: (n, tell) => inner.go(n, tell),
  listen: then => inner.listen((to, from, info) => then(toApp(to), toApp(from), info)),
  createHref: to => inner.createHref(write(to)),
  destroy: () => inner.destroy(),
}
// The account menu can change the theme too.
watch(dark, () => { const at = write(toApp(inner.location)); if (at !== inner.location) inner.replace(at, inner.state) })

/** True while the bar opens another screen: nothing asks about text that is not saved. */
export const jumping = ref(false)
function jump(address: string) {
  jumping.value = true
  location.hash = address
  setTimeout(() => {
    startWith(read(address).scene)
    fresh.value++
    void nextTick(() => { jumping.value = false })
  }, 30)
}
export const open = (id: string) => { const s = screens.find(x => x.id === id)!; jump(write(s.at(), design.value, s.scene)) }

/** The same page in the other design. */
export const turn = (d: Design, app: string) => jump(write(app, d))
