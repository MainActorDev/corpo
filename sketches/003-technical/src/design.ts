import { nextTick } from 'vue'
import { router } from './router'
import { frozen } from './size'
import { allow, connectModel, hire, install, pick, roles, setDark, setOnline, ui } from './state'
import { resetState } from './state/reset'

/**
 * window.DESIGN: draws any screen finished and still, for the design tool.
 * One entry for each screen: id, name, address, and what happened before it.
 */
type Screen = [id: string, name: string, path: string, before?: () => void]
const hireEditor = () => {
  const r = roles[0]!
  return hire({ name: r.name, dept: r.dept, look: r.look, line: r.line, instructions: r.instructions, perTask: r.perTask, perDay: r.perDay, asks: ['Before it sends anything outside', 'Before it deletes a file'] }, r.plugins)
}
const groups: [string, Screen[]][] = [
  ['Start', [
    ['signin', 'Sign in', '/signin'],
    ['setup-name', 'Setup 1, name', '/setup'],
    ['setup-model', 'Setup 2, AI model', '/setup?step=2'],
    ['setup-agents', 'Setup 3, agents', '/setup?step=3'],
    ['setup-project', 'Setup 4, first project', '/setup?step=4'],
  ]],
  ['Home', [
    ['home', 'Home', '/home'],
    ['home-decided', 'Home, decision made', '/home', () => pick('A')],
  ]],
  ['Project', [
    ['chat', 'Project chat', '/projects/landing'],
    ['thread', 'Thread with a decision', '/projects/landing/design'],
    ['thread-working', 'Thread, working', '/projects/landing/form'],
    ['decision', 'Decision', '/projects/landing/decide'],
    ['decided', 'Decision made', '/projects/landing/decide', () => pick('A')],
    ['board', 'Board', '/projects/landing/board'],
    ['files', 'Files', '/projects/landing/files'],
    ['file', 'File to approve', '/projects/landing/files?doc=comparison'],
    ['project-new', 'New project', '/projects/new'],
  ]],
  ['Company', [
    ['company', 'Company', '/company'],
    ['agent', 'Agent profile', '/company/engineer'],
    ['hire', 'Hire an agent', '/company/hire'],
    ['company-hired', 'Company, agent hired', '/company?joined=video-editor', () => void hireEditor()],
  ]],
  ['Plugins', [
    ['plugins', 'Plugin library', '/plugins'],
    ['plugin', 'Plugin page', '/plugins/video-cutter'],
    ['plugin-installed', 'Plugin, new agent allowed', '/plugins/video-cutter', () => {
      const id = hireEditor()
      install('video-cutter')
      allow('video-cutter', id, true)
    }],
  ]],
  ['Activity', [['activity', 'Activity and usage', '/activity']]],
  ['Settings', [
    ['settings-profile', 'Profile and sign-in', '/settings/profile'],
    ['settings-company', 'Company', '/settings/company'],
    ['settings-models', 'AI models', '/settings/models', () => connectModel('openai', 'sk-sample-1234')],
    ['settings-limits', 'Limits', '/settings/limits'],
    ['settings-notifications', 'Notifications', '/settings/notifications'],
    ['settings-secrets', 'Secrets', '/settings/secrets'],
    ['settings-appearance', 'Appearance', '/settings/appearance'],
    ['settings-server', 'Server', '/settings/server'],
  ]],
  ['States', [
    ['thread-stopped', 'Stopped at its limit', '/projects/landing/examples'],
    ['chat-reconnecting', 'Reconnecting', '/projects/landing', () => setOnline(false)],
    ['project-empty', 'Empty project', '/projects/docs'],
    ['model-off', 'AI model disconnected', '/settings/models'],
    ['plugin-asks', 'Plugin asks for access', '/plugins/page-analytics'],
  ]],
  ['Phone', [
    ['signin-phone', 'Sign in', '/signin'],
    ['home-phone', 'Home', '/home'],
    ['chat-phone', 'Project chat', '/projects/landing'],
    ['thread-phone', 'Thread', '/projects/landing/design'],
    ['decision-phone', 'Decision', '/projects/landing/decide'],
    ['needs-phone', 'Needs you', '/needs'],
    ['company-phone', 'Company', '/company'],
    ['plugins-phone', 'Plugins', '/plugins'],
    ['settings-phone', 'Settings', '/settings'],
    ['activity-phone', 'Activity', '/activity'],
  ]],
]
const screens = groups.flatMap(g => g[1])
const isPhone = (id: string) => id.endsWith('-phone')

/** The screen an address leads to. Addresses without a screen of their own go to the one of their kind. */
function screenFor(path: string, phone: boolean) {
  const kinds: [RegExp, string][] = [
    [/^\/settings$/, 'settings-profile'],
    [/^\/projects$/, 'chat'],
    [/^\/projects\/[^/]+\/files\?doc=/, 'file'],
    [/^\/projects\/[^/]+\/decide/, 'decision'],
    [/^\/projects\/[^/]+\/board/, 'board'],
    [/^\/projects\/[^/]+\/files/, 'files'],
    [/^\/projects\/(?:docs|pricing)$/, 'project-empty'],
    [/^\/projects\/landing\/examples/, 'thread-stopped'],
    [/^\/projects\/landing\/(?:brief|form)/, 'thread-working'],
    [/^\/projects\/[^/]+\/./, 'thread'],
    [/^\/company\/./, 'agent'],
    [/^\/plugins\/./, 'plugin'],
  ]
  const hit = screens.find(s => s[2] === path && isPhone(s[0]) === phone && !s[3]) ?? screens.find(s => s[2] === path && isPhone(s[0]) === phone)
  const id = hit?.[0] ?? kinds.find(([r]) => r.test(path))?.[1]
  if (!id || isPhone(id) === phone)
    return id
  return screens.some(s => s[0] === `${id}-phone`) ? `${id}-phone` : undefined
}

/** Layer names and links, read from what is already in the page. */
function label(root: HTMLElement, phone: boolean) {
  for (const el of root.querySelectorAll<HTMLElement>('main, header, nav, aside, section, article, form, figure')) {
    if (el.dataset.name || el.closest('[inert]'))
      continue
    const head = el.querySelector('h1, h2, h3, figcaption')
    el.dataset.name = (el.ariaLabel || head?.textContent || el.tagName).trim().slice(0, 40)
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-to], a[href^="#/"]')) {
    const id = screenFor(el.dataset.to ?? el.getAttribute('href')!.slice(1), phone)
    if (id)
      el.dataset.go = id
  }
}

let last = Promise.resolve()
function render(id: string, mode: 'light' | 'dark') {
  const s = screens.find(x => x[0] === id)
  if (!s)
    throw new Error(`No screen ${id}`)
  const root = document.getElementById('app')!
  const phone = isPhone(id)
  frozen.on = true
  frozen.width = phone ? 390 : 1440
  document.documentElement.classList.add('design')
  root.dataset.name = s[1]
  root.style.setProperty('--design-w', `${frozen.width}px`)
  root.style.setProperty('--design-h', `${phone ? 844 : 900}px`)
  const drawing = ui.drawing + 1
  resetState()
  ui.signedIn = true
  s[3]?.()
  setDark(mode === 'dark')
  window.scrollTo(0, 0)
  last = router.replace(s[2]).then(async () => {
    ui.drawing = drawing
    await nextTick()
    ;(document.activeElement as HTMLElement | null)?.blur()
    label(root, phone)
    // The measured pictures inside settle one frame later.
    await new Promise(done => setTimeout(done, 40))
    ;(document.activeElement as HTMLElement | null)?.blur()
    label(root, phone)
  })
  return root
}

const tokens = ['background', 'foreground', 'card', 'card-foreground', 'popover', 'popover-foreground', 'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground', 'accent', 'accent-foreground', 'destructive', 'destructive-foreground', 'border', 'input', 'ring', 'inset', 'mark', 'mark-edge', 'ok', 'bad', 'ask'].map(t => `c-${t}`)

export function startDesign() {
  Object.assign(window, {
    DESIGN: {
      flow: groups.map(([title, list]) => [title, list.map(([id, name]) => [id, name])]),
      modes: ['light', 'dark'],
      tokens,
      render,
      /** Settles when the last screen is fully drawn. */
      ready: () => last,
    },
  })
}
