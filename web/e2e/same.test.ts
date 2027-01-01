// After a lost connection a page shows exactly what a fresh load shows.
import type { Browser, Page } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, expect, signIn, test, threadOf, tryNow, untilState } from './support/test.ts'
import type { Site } from './support/site.ts'

/** Every field a page shows, by name. */
const shown = (page: Page) => page.evaluate(() => {
  const seen = (e: Element) => (e as HTMLElement).checkVisibility()
  const text = (e: Element | undefined | null) => (e as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? null
  const all = (sel: string) => [...document.querySelectorAll(sel)].filter(seen).map(text)
  const running = [...document.querySelectorAll('[data-state=working], [data-state-of-step=running]')].length > 0
  const fields = {
    title: document.title, address: location.pathname + location.search, notice: all('[data-offline]'), badge: all('[data-count]'), heading: all('main h1'),
    projects: all('nav[aria-label="Projects and threads"] ul:first-of-type li'), groups: all('[data-group]'), entries: all('[data-entry]'), entryStates: [...document.querySelectorAll('[data-entry]')].map(e => e.getAttribute('data-state')),
    panel: all('[data-panel] header'), doing: all('[data-doing]'), facts: all('[data-facts]'), strip: [...document.querySelectorAll('[data-trace] [title]')].filter(seen).map(e => e.getAttribute('title')),
    filters: all('[data-panel] [data-kind][aria-pressed]'), steps: all('[data-step]'), stepStates: [...document.querySelectorAll('[data-step]')].map(e => e.getAttribute('data-state-of-step')),
    inputs: all('[data-input]'), files: all('[data-file]'), posts: all('[data-post-by]'), questions: all('[data-need]'), waits: all('[data-waits]'), end: all('[data-finished]'), composers: all('[data-composer]'), nothing: all('[data-nothing]'),
  }
  // Clocks that run now cannot be equal to the digit in two tabs. They are compared as numbers below.
  const still = running ? JSON.parse(JSON.stringify(fields).replace(/\b\d+:\d\d\b/g, 'T').replace(/(running) [\d.]+m?s/g, '$1 T')) as typeof fields : fields
  const [m, s] = (text([...document.querySelectorAll('[data-elapsed]')].find(seen)) ?? '0:0').split(':').map(Number)
  return { fields: still, running, elapsed: m! * 60 + s! }
})

async function sameAsFresh(page: Page, site: Site, browser: Browser, when: string): Promise<void> {
  const context = await browser.newContext({ baseURL: site.origin, viewport: page.viewportSize(), storageState: await page.context().storageState() })
  // Work goes on between the two looks, so a difference counts only when it stays.
  await expect(async () => {
    const fresh = await context.newPage()
    try {
      await fresh.goto(page.url())
      await expect(fresh.locator('main')).toBeVisible()
      await fresh.waitForLoadState('load')
      await expect(fresh.locator('[data-loading]')).toHaveCount(0)
      await fresh.waitForFunction(() => document.querySelector('[data-steps], [data-waits], [data-need], [data-nothing]') && (!document.querySelector('[data-state=done], [data-state=needs_you]') || document.querySelector('[data-file], [data-entry] .text-balance')))
      const [a, b] = await Promise.all([shown(page), shown(fresh)])
      expect(a.fields, when).toEqual(b.fields)
      expect(Math.abs(a.elapsed - b.elapsed), `${when}: time`).toBeLessThanOrEqual(1)
    } finally { await fresh.close() }
  }).toPass({ timeout: 30_000, intervals: [100, 200, 300] })
  await context.close()
}

async function restart(page: Page, site: Site, signal: 'SIGTERM' | 'SIGKILL'): Promise<void> {
  await site.stop(signal)
  await expect(page.locator('[data-offline]')).toContainText('You see the last known state')
  // The clock of a running task stands still, because nobody knows whether it runs.
  const before = (await shown(page)).elapsed
  await page.waitForFunction(from => performance.now() - from > 1500, await page.evaluate(() => performance.now()))
  expect((await shown(page)).elapsed).toBe(before)
  await site.start()
  await tryNow(page)
  await expect(page.locator('[data-offline]')).toHaveCount(0)
}

for (const [name, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(name, () => {
    test.use({ pace: 2, hold: 2, viewport })
    test('same as fresh after every cut of the whole story', async ({ page, site, browser }) => {
      test.setTimeout(240_000)
      await signIn(page, site)
      const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
      const check = (when: string) => sameAsFresh(page, site, browser, when)
      await page.goto(first.path)
      await expect(page.locator('[data-kind=tool]').first()).toBeVisible()
      await check('without a cut')

      await restart(page, site, 'SIGTERM')
      await check('after a restart in the first task')

      const steps = (await first.answer()).steps.length
      await page.context().setOffline(true)
      await expect(page.locator('[data-offline]')).toBeVisible()
      site.go()
      await expect.poll(async () => (await first.answer()).steps.length).toBeGreaterThan(steps)
      await page.context().setOffline(false)
      await expect(page.locator('[data-offline]')).toHaveCount(0)
      await check('after the browser was offline')

      await restart(page, site, 'SIGKILL')
      await check('after a crash')
      await page.goto(second.path)
      await untilState(page, FIRST, 'done')
      await check('second task runs')

      await page.context().setOffline(true)
      await untilState(page, SECOND, 'needs_you')
      await page.context().setOffline(false)
      await expect(page.locator('[data-need]')).toBeVisible()
      await check('the question came while offline')

      await page.goto('/needs')
      await expect(page.locator('[data-need]')).toBeVisible()
      await restart(page, site, 'SIGTERM')
      await check('Needs you after a restart')
      await page.getByRole('button', { name: 'Developers' }).click()
      await expect(page.locator('[data-nothing]')).toBeVisible()
      await check('answered')

      await page.goto(second.path)
      await restart(page, site, 'SIGKILL')
      await untilState(page, SECOND, 'done')
      await expect(page.locator('[data-finished]')).toBeVisible()
      await check('the end')
      await page.goto(first.path)
      await expect(page.locator('[data-finished]')).toBeVisible()
      await page.context().setOffline(true)
      await expect(page.locator('[data-offline]')).toBeVisible()
      await page.context().setOffline(false)
      await expect(page.locator('[data-offline]')).toHaveCount(0)
      await check('nothing new after a cut')
    })
  })
}

test('an older answer never replaces a newer one', async ({ page, site }) => {
  await signIn(page, site)
  const { id, path } = await threadOf(page, SECOND)
  await untilState(page, SECOND, 'needs_you')
  await page.goto(path)
  await expect(page.locator('[data-need]')).toBeVisible()
  const post = (text: string) => page.evaluate(([url, body]) => fetch(url!, { method: 'POST', headers: { 'content-type': 'application/json' }, body }), [`/api/threads/${id}/posts`, JSON.stringify({ requestId: crypto.randomUUID(), text })])
  const old = await (await page.request.get(`/api/threads/${id}`)).text()
  await post('First note')
  await expect(page.locator('[data-post-by]')).toHaveText(/First note/)

  // Something between the server and the page repeats an answer from before the note.
  let served = 0
  await page.route(`**/api/threads/${id}`, r => { served++; return r.fulfill({ body: old, contentType: 'application/json' }) })
  await page.evaluate(() => {
    const w = window as unknown as { fewest: number }
    w.fewest = 1
    new MutationObserver(() => { w.fewest = Math.min(w.fewest, document.querySelectorAll('[data-post-by]').length) }).observe(document.body, { childList: true, subtree: true })
  })
  await post('Second note')
  await expect.poll(() => served).toBeGreaterThan(1)
  expect(await page.evaluate(() => (window as unknown as { fewest: number }).fewest)).toBe(1)
  await page.unroute(`**/api/threads/${id}`)
  await expect(page.locator('[data-post-by]')).toHaveCount(2)
})

/** A stream that says only what the test says. */
const ownStream = (page: Page) => page.addInitScript(() => {
  const all: EventTarget[] = []
  class Stream extends EventTarget { onopen: (() => void) | null = null; onerror = null; constructor() { super(); all.push(this); setTimeout(() => this.onopen?.()) } close() {} }
  Object.assign(window, { EventSource: Stream, tell: (name: string, id: number) => all.at(-1)!.dispatchEvent(new MessageEvent(name, { lastEventId: String(id), data: JSON.stringify({ id: String(id), changed: ['/api/questions'] }) })) })
})

test('only what is older than the event is asked for again, and several events are one request', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await ownStream(page)
  const now = await (await page.request.get('/api/questions')).json() as { asOf: string }
  const at = Number(now.asOf)
  let newest = at
  let asked = 0
  await page.route('**/api/questions', r => { asked++; return r.fulfill({ json: { ...now, asOf: String(newest) } }) })
  await page.goto('/needs')
  await expect(page.locator('[data-need]')).toBeVisible()
  const pause = () => page.evaluate(() => new Promise(done => setTimeout(done, 300)))
  const tell = (...ids: number[]) => page.evaluate(list => { for (const id of list) (window as unknown as { tell(name: string, id: number): void }).tell('change', id) }, ids)
  await pause()
  asked = 0
  await tell(at - 1, at)
  await pause()
  expect(asked).toBe(0)
  newest = at + 3
  await tell(at + 1, at + 2, at + 3)
  await expect.poll(() => asked).toBe(1)
  await pause()
  expect(asked).toBe(1)
})

test('after a reset everything is loaded again, also when the numbers start lower', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await ownStream(page)
  const now = await (await page.request.get('/api/questions')).json() as { asOf: string }
  let answer: object = now
  await page.route('**/api/questions', r => r.fulfill({ json: answer }))
  await page.goto('/needs')
  await expect(page.locator('[data-need]')).toBeVisible()
  // The database was put back to an earlier day: its events count from a lower number.
  answer = { questions: [], paused: [], asOf: '3' }
  await page.evaluate(() => (window as unknown as { tell(name: string, id: number): void }).tell('reset', 3))
  await expect(page.locator('[data-nothing]')).toBeVisible()
})

test.describe(() => {
  test.use({ hold: 1 })
  test('a device with a wrong clock shows the right running time', async ({ page, site }) => {
    await page.addInitScript(() => { const real = Date.now; Date.now = () => real() + 3_600_000 })
    await signIn(page, site)
    const t = await threadOf(page, FIRST)
    await page.goto(t.path)
    await expect(page.locator('[data-steps]')).toBeVisible()
    const { task } = await t.answer()
    const real = (task!.used.ms + Date.now() - task!.runningSince!) / 1000
    const { elapsed } = await shown(page)
    expect(Math.abs(elapsed - real)).toBeLessThan(2.5)
    await expect.poll(async () => (await shown(page)).elapsed).toBeGreaterThan(elapsed)
  })
})
