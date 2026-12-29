// The new pages and the coordinator: after each cut a page shows what a fresh load shows.
import type { Browser, Page } from '@playwright/test'
import { ready, send, useTavily } from './support/company.ts'
import { SECOND, call, door, plays, roleOf, story } from './support/outside.ts'
import { LAPTOP, PHONE, expect, test, untilState, tryNow } from './support/test.ts'
import type { Site } from './support/site.ts'

test.use({ program: 'real' })
/** All that a page says, and what its fields and switches stand at. Running clocks are left out. */
const shown = (page: Page) => page.evaluate(() => {
  const main = document.querySelector('main')!
  return {
    title: document.title, address: location.pathname, notice: document.querySelectorAll('[data-offline]').length, badge: document.querySelector('[data-count]')?.textContent ?? null,
    text: main.innerText.replace(/\b\d+:\d\d of\b/g, 'T of').replace(/\b\d+(\.\d)?m?s\b/g, 'T').replace(/\s+/g, ' '),
    fields: [...main.querySelectorAll<HTMLInputElement>('input, select, textarea')].map(e => e.value), switches: [...main.querySelectorAll('[aria-checked]')].map(e => e.getAttribute('aria-checked')),
    coordinator: [...main.querySelectorAll('[data-coordinator]')].map(e => e.getAttribute('data-coordinator')),
  }
})
async function sameAsFresh(page: Page, site: Site, browser: Browser, when: string): Promise<void> {
  const context = await browser.newContext({ baseURL: site.origin, viewport: page.viewportSize(), storageState: await page.context().storageState() })
  await expect(async () => {
    const fresh = await context.newPage()
    try {
      await fresh.goto(page.url())
      await expect(fresh.locator('main')).toBeVisible()
      await expect(fresh.locator('[data-loading]')).toHaveCount(0)
      const [a, b] = [await shown(page), await shown(fresh)]
      expect(b.text.length, when).toBeGreaterThan(40)
      expect(a, when).toEqual(b)
    } finally { await fresh.close() }
  }).toPass({ timeout: 30_000, intervals: [100, 200, 300] })
  await context.close()
}

for (const [name, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(name, () => {
    test.use({ viewport })
    test('changes that were missed are there after the cut, on every new page', async ({ page, site, browser }) => {
      test.setTimeout(240_000)
      await ready(page, site)
      // Another tab of the owner makes the changes while this one hears nothing.
      const elsewhere = await browser.newContext({ baseURL: site.origin, storageState: await page.context().storageState() })
      const other = await elsewhere.newPage()
      await other.goto('/needs')
      const agents = (await (await other.request.get('/api/plugins')).json() as { plugins: { agents: { id: string }[] }[] }).plugins[0]!.agents
      let n = 0
      for (const [path, change] of [
        ['/settings/secrets', () => send(other, '/api/keys/zai/test')],
        ['/settings/secrets', () => send(other, '/api/keys/tavily/remove')],
        ['/settings/limits', () => send(other, '/api/limits', { limits: { dayMicros: 4_000_000 + ++n, taskMs: 600_000, timeZone: 'Asia/Jakarta' } })],
        ['/settings/models', () => send(other, '/api/keys/zai/remove')],
        ['/plugins/web-search', () => send(other, '/api/plugins/web-search/access', { agentId: agents[1]!.id, allowed: true })],
        ['/plugins/web-search', () => send(other, '/api/plugins/web-search/service', { service: 'searxng', address: 'http://searxng:8080' })],
        ['/plugins/web-search', () => send(other, '/api/plugins/web-search/service/test')],
        ['/plugins/web-search', () => useTavily(other)],
        ['/settings/models', () => send(other, '/api/plugins/web-search/service', { service: 'searxng' })],
        ['/settings/secrets', () => useTavily(other)],
        ['/settings/profile', () => other.request.get('/api/me')],
        ['/projects/new', () => send(other, '/api/projects', { name: 'Another', goal: 'x' })],
      ] as const) {
        await page.goto(path)
        await expect(page.locator('main h2').first()).toBeVisible()
        await expect(page.locator('[data-loading]')).toHaveCount(0)
        const before = await shown(page)
        await page.context().setOffline(true)
        await expect(page.locator('[data-offline]')).toBeVisible()
        await change()
        // Nothing of it is known here yet.
        expect((await shown(page)).fields, path).toEqual(before.fields)
        await page.context().setOffline(false)
        await expect(page.locator('[data-offline]')).toHaveCount(0)
        await sameAsFresh(page, site, browser, `${path} after the browser was offline`)
      }
      for (const [signal, path] of [['SIGTERM', '/settings/limits'], ['SIGKILL', '/settings/secrets']] as const) {
        await page.goto(path)
        await expect(page.locator('main h2').first()).toBeVisible()
        await site.stop(signal)
        await expect(page.locator('[data-offline]')).toBeVisible()
        await site.start()
        await tryNow(page)
        await expect(page.locator('[data-offline]')).toHaveCount(0)
        await sameAsFresh(page, site, browser, `${path} after ${signal}`)
      }
      await elsewhere.close()
    })

    test('with the coordinator at work, asking and done', async ({ page, site, browser, outside }) => {
      test.setTimeout(240_000)
      let reads = door()
      let asks = true
      outside!.answer = async r => {
        if (roleOf(r) !== 'coordinator') return story(r)
        await reads.wait()
        if (asks) return plays({ coordinator: [call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] })] })(r)
        return story({ ...r, messages: r.messages.slice(0, 2) })
      }
      const id = await ready(page, site)
      const check = (when: string) => sameAsFresh(page, site, browser, when)
      const cut = async (during: () => Promise<unknown>) => {
        await page.context().setOffline(true)
        await expect(page.locator('[data-offline]')).toBeVisible()
        await during()
        await page.context().setOffline(false)
        await expect(page.locator('[data-offline]')).toHaveCount(0)
      }
      await page.goto(`/projects/${id}`)
      await page.getByLabel('Message the project').fill('Compare the tools, then write a brief')
      await page.getByLabel('Message the project').press('Enter')
      await expect(page.locator('[data-coordinator=working]')).toBeVisible()
      await check('the coordinator reads')
      await site.stop('SIGKILL')
      await expect(page.locator('[data-offline]')).toBeVisible()
      await site.start()
      await tryNow(page)
      await expect(page.locator('[data-offline]')).toHaveCount(0)
      await expect(page.locator('[data-coordinator=working]')).toBeVisible()
      await check('it reads again after a crash')
      const state = async () => (await (await page.request.get(`/api/projects/${id}`)).json() as { coordinator: { state: string } | null }).coordinator?.state
      await cut(async () => {
        reads.open()
        await expect.poll(state).toBe('needs_you')
      })
      await expect(page.locator('[data-coordinator] [data-need]')).toBeVisible()
      await check('it asked while the page was offline')
      reads = door()
      asks = false
      await page.getByRole('button', { name: 'Indonesia' }).click()
      await expect(page.locator('[data-coordinator=working]')).toBeVisible()
      await cut(async () => {
        reads.open()
        await untilState(page, SECOND, 'needs_you')
      })
      await expect(page.locator('[data-finished-line]')).toBeVisible()
      await check('threads were opened and one finished while offline')
    })
  })
}
