import { test as base, expect, type BrowserContext, type Page, type Route } from '@playwright/test'
import type { ProjectAnswer, ProjectsAnswer, Read, ThreadAnswer } from '../../../server/src/api-types.ts'
import { freePort } from './ports.ts'
import { startOutside, type Outside } from './outside.ts'
import { Site, type Program } from './site.ts'

export { expect }
export const LAPTOP = { width: 1440, height: 900 }
export const PHONE = { width: 390, height: 844 }
export const FIRST = 'Compare landing page tools'
export const SECOND = 'Write the landing page brief'

/** What a page did that it must never do. */
export interface Trouble { rules: string[]; errors: string[]; elsewhere: string[]; network: string[] }

/** The browser writes a line for each request that fails. Tests that stop the server expect those, the others do not. */
const isNetwork = (text: string) => text.startsWith('Failed to load resource')
/** Playwright itself puts the script above into every frame. The frame of a page refuses it, as it refuses every script. */
const isRefusedHere = (text: string, pages: string) => ['about:blank', `${pages}/page/`].some(at => text.startsWith(`Blocked script execution in '${at}`))

/** `pages` is the second address, where the pages of the Designer are. */
export async function watchTrouble(context: BrowserContext, origin: string, pages: string): Promise<Trouble> {
  const t: Trouble = { rules: [], errors: [], elsewhere: [], network: [] }
  await context.exposeBinding('reportRule', (_source, text: string) => { t.rules.push(text) })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', e => (window as unknown as { reportRule(t: string): void }).reportRule(`${e.violatedDirective} ${e.blockedURI}`))
  })
  context.on('request', r => { if (![origin, pages].some(o => r.url().startsWith(`${o}/`)) && !/^(data|blob|about):/.test(r.url())) t.elsewhere.push(r.url()) })
  context.on('console', m => { if (['error', 'warning'].includes(m.type()) && !isRefusedHere(m.text(), pages)) (isNetwork(m.text()) ? t.network : t.errors).push(m.text()) })
  context.on('weberror', e => { t.errors.push(String(e.error())) })
  return t
}

interface Options { program: Program; pace: number; hold: number | undefined; account: boolean; strict: boolean }
export const test = base.extend<Options & { outside: Outside | undefined; site: Site; trouble: Trouble }>({
  program: ['demo', { option: true }],
  pace: [0.15, { option: true }],
  /** The agents of the demo stop after so many steps, until `site.go()`. For tests that need one at work: the browser may be slow. */
  hold: [undefined, { option: true }],
  account: [true, { option: true }],
  /** Also fails on a request that failed. Off for tests that stop the server or type a wrong password. */
  strict: [false, { option: true }],
  /** The stand-ins for z.ai and Tavily. They run here, so that a test can say what they answer. */
  outside: async ({ program }, use) => {
    const outside = program === 'real' || program === 'shelf' ? await startOutside() : undefined
    await use(outside)
    await outside?.close()
  },
  site: async ({ browser, program, pace, hold, account, outside }, use, info) => {
    const site = new Site(await freePort(info.parallelIndex), { program, pace, hold, account, services: outside?.services })
    try {
      // The agents start with the server, so the browser must be ready before.
      await (await browser.newPage()).close()
      await site.start()
      await use(site)
      if (info.status !== info.expectedStatus) await info.attach('server', { body: site.output })
    } finally { await site.remove() }
  },
  baseURL: async ({ site }, use) => { await use(site.origin) },
  trouble: [async ({ context, site, strict }, use) => {
    const t = await watchTrouble(context, site.origin, site.pagesOrigin)
    await use(t)
    expect(t.rules, 'content rules').toEqual([])
    expect(t.errors, 'console errors').toEqual([])
    expect(t.elsewhere, 'requests to other hosts').toEqual([])
    if (strict) expect(t.network, 'failed requests').toEqual([])
  }, { auto: true }],
})

export async function typeSignIn(page: Page, site: Site, change: { password?: string; code?: string } = {}): Promise<void> {
  const { password } = site.account!
  await page.getByLabel('Password', { exact: true }).fill(change.password ?? password)
  await page.getByRole('button', { name: 'Continue' }).click()
  const code = change.code ?? site.code()
  if (/^\d{6}$/.test(code)) {
    // The last digit sends the form.
    await page.getByLabel('Digit 1').click()
    await page.keyboard.type(code)
  } else {
    await page.getByRole('button', { name: 'Use a backup code' }).click()
    await page.getByLabel('Backup code').fill(code)
    await page.getByRole('button', { name: 'Sign in' }).click()
  }
}

export async function signIn(page: Page, site: Site, path = '/'): Promise<void> {
  await page.goto(path)
  await typeSignIn(page, site)
  await expect(page).not.toHaveURL(/sign-in/)
}

/** Asks the API with the session of this browser. */
export async function api<T extends Read>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(path)
  expect(res.ok(), path).toBe(true)
  return await res.json() as T
}
export async function theProject(page: Page): Promise<ProjectAnswer> {
  const { projects } = await api<ProjectsAnswer>(page, '/api/projects')
  return api<ProjectAnswer>(page, `/api/projects/${projects[0]!.id}`)
}
export async function threadOf(page: Page, title: string) {
  const p = await theProject(page)
  const t = p.threads.find(x => x.title === title)!
  return { id: t.id, path: `/projects/${p.project.id}/${t.id}`, project: `/projects/${p.project.id}`, answer: () => api<ThreadAnswer>(page, `/api/threads/${t.id}`) }
}
/** Waits on the server, not on the page, so that the page itself is still to be checked. */
export async function untilState(page: Page, title: string, state: string): Promise<void> {
  await expect.poll(async () => (await theProject(page)).threads.find(t => t.title === title)?.task?.state, { timeout: 60_000 }).toBe(state)
}
/** What the project chat shows of a thread. */
export const entry = (page: Page, title: string) => page.locator('[data-entry]').filter({ has: page.locator('[data-thread] > :first-child', { hasText: title }) })
/** Takes the next thing the owner sends to such an address. What the page reads there goes on as before. */
export async function onNextPost(page: Page, address: string, then: (route: Route) => Promise<void>): Promise<void> {
  let taken = false
  await page.route(address, r => {
    if (taken || r.request().method() !== 'POST') return r.fallback()
    taken = true
    return then(r)
  })
}

/** Presses "Try now". The page also tries by itself: when it is faster than the click, the button is gone, and that is fine. */
export async function tryNow(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Try now' }).click({ timeout: 15_000 }).catch(async e => {
    if (await page.locator('[data-offline]').count() > 0) throw e
  })
}
