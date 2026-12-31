// Where the sketch is. The address holds the design, the screen and the theme: #/a/list?theme=light
import { createWebHashHistory, type RouterHistory } from 'vue-router'
import { nextTick, ref, watch } from 'vue'
import { dark, setDark } from '@web/state/theme'
import { forgetTyped } from '@web/state/sending'
import { reset, sample, skills } from './skills.ts'
import { resetServer } from './server.ts'

export type Design = 'a' | 'b'
export const design = ref<Design>('a')
/** Goes up when the bar opens a screen. The app starts again then, with fresh sample data. */
export const fresh = ref(0)

/** `at` is the address inside the app. `~` stands for the place of the skills in each design. */
export const screens = [
  { id: 'list', name: '1. List of skills', at: '~' },
  { id: 'empty', name: '1. No skill yet', at: '~?first=1' },
  { id: 'skill', name: '2. One skill', at: '~/tone-of-voice' },
  { id: 'edit', name: '3. Change a skill', at: '~/tone-of-voice?edit=1' },
  { id: 'new', name: '3. Write a new one', at: '~/new' },
  { id: 'choose', name: '4. Import, choose', at: '~/import', note: 'In this sketch both buttons take the same sample folder.' },
  { id: 'import', name: '4. Import, before saving', at: '~/import?check=1' },
  { id: 'agent', name: '5. Agent profile', at: '/company/product-manager' },
  { id: 'hire', name: '6. Hire an agent', at: '/company/hire', note: 'Two skills are ticked already, as if you had done it.' },
  { id: 'thread', name: '7. Thread, a skill was opened', at: '/projects/website/questions-page' },
  { id: 'none', name: '7. Thread, none was opened', at: '/projects/website/check-numbers' },
  { id: 'problem', name: '8. Problem in a file', at: '~/seo-basics' },
  { id: 'unused', name: '8. No agent uses it', at: '~/interview-notes' },
  { id: 'remove', name: '8. Remove', at: '~/tone-of-voice?remove=1' },
] as const

const home = (d: Design) => d === 'a' ? '/company/skills' : '/skills'
/** The place of the skills in the design that is shown. */
export const skillsAt = () => home(design.value)
export const skillAt = (name: string) => `${skillsAt()}/${name}`

const split = (address: string) => {
  const [path = '', query = ''] = address.split('?')
  const q = new URLSearchParams(query)
  const light = q.get('theme') === 'light'
  q.delete('theme')
  const m = /^\/([ab])(\/.*)?$/.exec(path)
  return { design: (m?.[1] ?? 'a') as Design, rest: (m?.[2] ?? '/list') + (q.size ? `?${q}` : ''), light }
}
function toApp(address: string): string {
  const { design: d, rest } = split(address)
  const s = screens.find(x => `/${x.id}` === rest)
  return s ? s.at.replace('~', home(d)) : rest
}
function toAddress(app: string, d = design.value, light = !dark.value): string {
  let at = app
  if (at === home(d) && !skills.length) at += '?first=1'
  const s = screens.find(x => x.at.replace('~', home(d)) === at)
  const rest = s ? `/${s.id}` : at
  return `/${d}${rest}${light ? `${rest.includes('?') ? '&' : '?'}theme=light` : ''}`
}

/** Before the router hears of it, so that every part of the page knows the design. */
function follow() {
  const now = split(location.hash.slice(1))
  design.value = now.design
  if (dark.value === now.light) setDark(!now.light)
  const first = now.rest === '/empty'
  if (first !== (sample.value === 'empty')) startWith(first)
}
function startWith(empty: boolean) {
  forgetTyped()
  reset(empty ? 'empty' : 'full', location.hash.includes('/hire'))
  resetServer()
}
export function startAt() {
  follow()
  startWith(split(location.hash.slice(1)).rest === '/empty')
}
follow()
window.addEventListener('popstate', follow)

const inner = createWebHashHistory()
export const history: RouterHistory = {
  base: inner.base,
  get location() { return toApp(inner.location) },
  get state() { return inner.state },
  push: (to, data) => inner.push(toAddress(to), data),
  replace: (to, data) => inner.replace(toAddress(to), data),
  go: (n, tell) => inner.go(n, tell),
  listen: then => inner.listen((to, from, info) => then(toApp(to), toApp(from), info)),
  createHref: to => inner.createHref(toAddress(to)),
  destroy: () => inner.destroy(),
}

// The account menu can change the theme too.
watch(dark, () => { const at = toAddress(toApp(inner.location)); if (at !== inner.location) inner.replace(at, inner.state) })

/** True while the bar opens another screen: nothing asks about text that is not saved. */
export const jumping = ref(false)
export function open(d: Design, screen: string) {
  jumping.value = true
  location.hash = `/${d}/${screen}${dark.value ? '' : `${screen.includes('?') ? '&' : '?'}theme=light`}`
  setTimeout(() => {
    startWith(screen === 'empty')
    fresh.value++
    void nextTick(() => { jumping.value = false })
  }, 30)
}
/** The same page in the other design. */
export function turn(d: Design, app: string) {
  const at = app.startsWith(home(design.value)) ? home(d) + app.slice(home(design.value).length) : app
  open(d, toAddress(at, d, false).slice(3))
}
