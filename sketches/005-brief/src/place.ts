// Where the sketch is. The address holds the design, the screen and the theme: #/a/home-late?theme=light
// A page that is no screen of the list keeps the sample it was opened with: #/a/company/researcher?scene=late
import { createWebHashHistory, type RouterHistory } from 'vue-router'
import { nextTick, ref, watch } from 'vue'
import { dark, setDark } from '@web/state/theme'
import { forgetTyped } from '@web/state/sending'
import { scenes, TODAY, back, type Scene } from './data.ts'
import { resetServer } from './server.ts'

export type Design = 'a' | 'b'
export const design = ref<Design>('a')
export const scene = ref<Scene>('usual')
/** Goes up when the bar opens a screen. The app starts again then, with fresh sample data. */
export const fresh = ref(0)

// The pages that are at another place in each design.
/** A: the brief on Home. B: a page of its own. */
export const briefAt = (id: string, d = design.value): string => d === 'a' ? `/?brief=${id}` : `/briefs/${id}`
/** A: a tab and pages. B: a panel beside the chat. */
export const schedulesAt = (project: string, d = design.value): string => d === 'a' ? `/projects/${project}/schedules` : `/projects/${project}?schedule=all`
export const scheduleAt = (project: string, id: string, edit = false, d = design.value): string => d === 'a' ? `/projects/${project}/schedules/${id}${edit ? '?edit=1' : ''}` : `/projects/${project}?schedule=${id}${edit ? '&edit=1' : ''}`
/** With `from` the form starts with what the plugin suggests. */
export const newScheduleAt = (project: string, from = '', d = design.value): string => d === 'a' ? `/projects/${project}/schedules/new${from ? `?from=${from}` : ''}` : `/projects/${project}?schedule=new${from ? `&from=${from}` : ''}`

const now = `news-${TODAY}`
interface Screen { id: string, name: string, scene: Scene, at: (d: Design) => string, note?: string }
const home = (id: string, name: string, s: Scene, note?: string): Screen => ({ id, name: `Home: ${name}`, scene: s, at: () => '/', ...note ? { note } : {} })
const brief = (id: string, name: string, s: Scene, which = now): Screen => ({ id, name: `Brief: ${name}`, scene: s, at: d => briefAt(which, d) })
const schedule = (id: string, name: string, s: Scene, edit = false): Screen => ({ id, name: `Schedule: ${name}`, scene: s, at: d => scheduleAt('news', 'morning', edit, d) })
const plugin = (id: string, name: string, s: Scene, at = '/plugins/morning-brief'): Screen => ({ id, name: `Plugins: ${name}`, scene: s, at: () => at })
export const screens: readonly Screen[] = [
  home('home', 'the brief of today', 'usual'),
  home('home-live', 'still being written', 'live', 'The clock of the sample stands at 06:03.'),
  home('home-late', 'started late', 'late', 'The clock of the sample stands at 08:30.'),
  home('home-quiet', 'a quiet day', 'quiet'),
  home('home-not-useful', 'marked not useful', 'not-useful'),
  home('home-early', 'before 06:00', 'early', 'The clock of the sample stands at 05:40.'),
  home('home-failed', 'the last one failed', 'failed'),
  home('home-paused', 'schedule paused', 'paused'),
  home('home-new', 'a new Corpo', 'new'),
  home('home-two', 'two projects', 'two'),
  brief('brief', 'the one of today', 'usual'),
  brief('brief-five', 'five long stories', 'five'),
  brief('brief-source', 'a source failed', 'source'),
  brief('brief-older', 'an older one', 'usual', `news-${back(3)}`),
  brief('brief-longest', 'the longest texts', 'longest'),
  { id: 'schedules', name: 'Schedule: the list', scene: 'usual', at: d => schedulesAt('news', d) },
  { id: 'schedules-none', name: 'Schedule: none yet', scene: 'usual', at: d => schedulesAt('shop', d) },
  schedule('schedule', 'on', 'usual'),
  schedule('schedule-off', 'never switched on', 'never'),
  schedule('schedule-running', 'running now', 'live'),
  schedule('schedule-left', 'left out', 'left'),
  schedule('schedule-paused', 'paused', 'paused'),
  schedule('schedule-no-agent', 'agent removed', 'no-agent'),
  schedule('schedule-no-price', 'no price known', 'no-price'),
  schedule('schedule-edit', 'the form', 'usual', true),
  schedule('schedule-wrong', 'the form with an error', 'wrong', true),
  schedule('schedule-longest', 'the longest texts', 'longest'),
  plugin('plugins', 'the list', 'fresh', '/plugins'),
  plugin('plugin-before', 'before the install', 'fresh'),
  plugin('plugin-after', 'installed, nothing done', 'installed'),
  plugin('plugin-done', 'installed, all done', 'usual'),
]

interface Place { design: Design, scene: Scene, app: string, light: boolean }
function read(address: string): Place {
  const [path = '', query = ''] = address.split('?')
  const q = new URLSearchParams(query)
  const light = q.get('theme') === 'light'
  const named = scenes.find(s => s === q.get('scene')) ?? 'usual'
  q.delete('theme')
  q.delete('scene')
  const m = /^\/([ab])(\/.*)?$/.exec(path)
  const d = (m?.[1] ?? 'a') as Design
  const rest = m?.[2] ?? '/'
  const s = screens.find(x => `/${x.id}` === rest)
  return s ? { design: d, scene: s.scene, app: s.at(d), light } : { design: d, scene: named, app: rest + (q.size ? `?${q}` : ''), light }
}
export const screenAt = (app: string, d = design.value, sc = scene.value): Screen | undefined => screens.find(s => s.scene === sc && s.at(d) === app)
function write(app: string, d = design.value, sc = scene.value, light = !dark.value): string {
  const s = screenAt(app, d, sc)
  const at = s ? `/${s.id}` : app
  const more = [...!s && sc !== 'usual' ? [`scene=${sc}`] : [], ...light ? ['theme=light'] : []].join('&')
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
export const open = (id: string) => { const s = screens.find(x => x.id === id)!; jump(write(s.at(design.value), design.value, s.scene)) }

/** The same page in the other design. */
export function turn(d: Design, app: string) {
  const s = screenAt(app)
  if (s) return jump(write(s.at(d), d, s.scene))
  const m = /^\/(?:\?brief=|briefs\/)(.+)$/.exec(app)
  const p = /^\/projects\/([^/?]+)(?:\/schedules(?:\/([^?]+))?|\?schedule=([^&]+))(?:[?&](.*))?$/.exec(app)
  const which = p?.[2] ?? p?.[3] ?? 'all'
  const to = m ? briefAt(m[1]!, d) : !p ? app : which === 'all' ? schedulesAt(p[1]!, d) : which === 'new' ? newScheduleAt(p[1]!, /from=(.+)/.exec(p[4] ?? '')?.[1], d) : scheduleAt(p[1]!, which, p[4] === 'edit=1', d)
  jump(write(to, d))
}
