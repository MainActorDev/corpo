// The pages of the Designer in the demo: every button, every size, both themes, the keyboard, and the same as a fresh load.
// The demo needs no Docker: its pictures lie next to it.
import type { Browser, Page } from '@playwright/test'
import type { FilesAnswer } from '../../server/src/api-types.ts'
import { DESIGN, NEXT, designStory, untilAsked, untilShown, test as withCamera } from './support/design.ts'
import { ready, send } from './support/company.ts'
import { look } from './support/look.ts'
import { pressAll, type Screen } from './support/walk.ts'
import type { Site } from './support/site.ts'
import { LAPTOP, PHONE, SECOND, api, entry, expect, signIn, test, threadOf, tryNow, untilState } from './support/test.ts'

/** Signed in, with the question of the Product Manager answered, until the Designer asks. */
async function demoAsked(page: Page, site: Site) {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await page.goto('/needs')
  await page.getByRole('button', { name: 'Developers' }).click()
  return untilAsked(page)
}
const filesOf = async (page: Page, project: string) => (await api<FilesAnswer>(page, `/api${project}/files`)).files
const at = (files: FilesAnswer['files'], path: string) => files.find(f => f.path === path)!.versions.at(-1)!.versionId

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every button and link of the new pages does something', async ({ page, site }) => {
      test.setTimeout(600_000)
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      const d = await demoAsked(page, site)
      const files = await filesOf(page, d.project)
      await page.route(/\/api\/(decisions\/.*\/(answer|undo)|requests\/.*\/stop|sign-out|.*\/posts)$/, r => r.request().method() === 'POST' ? r.abort() : r.continue())
      const file = (path: string) => `${d.project}/files?file=${at(files, path)}`
      const asks: Screen[] = [
        ['decision', d.path, '[data-page=shown]'],
        ['confirmation', d.path, '[data-page=shown]', () => page.getByRole('button', { name: 'Pick A', exact: true }).click()],
        ['feedback', d.path, '[data-page=shown]', async () => { await page.getByRole('button', { name: 'Neither, give feedback' }).click(); await page.getByLabel('Your feedback').fill('Shorter') }],
        ['files', `${d.project}/files`, '[data-result]'], ['a page as a file', file('design/direction-a.html'), '[data-page=shown]'], ['a text as a file', file('docs/brief.md'), '[data-markdown]'],
      ]
      const one = await pressAll(page, asks)
      expect(one.dead).toEqual([])
      expect(one.pressed).toBeGreaterThan(20)
      await page.request.post(`/api/decisions/${d.id}/answer`, { data: { requestId: 'pick-by-test-1', pick: 'A' }, headers: { origin: site.origin } })
      const two = await pressAll(page, [['decided', d.path, '[data-page=shown]']])
      expect(two.dead).toEqual([])
    })
  })
}

for (const [size, viewport] of [['1440', LAPTOP], ['1024', { width: 1024, height: 768 }], ['390', PHONE], ['320', { width: 320, height: 568 }]] as const) {
  test(`the new pages at ${size} px, both themes`, async ({ page, site }) => {
    test.setTimeout(240_000)
    await page.setViewportSize(viewport)
    const d = await demoAsked(page, site)
    const files = await filesOf(page, d.project)
    const see = async (what: string, path: string, there: string) => {
      await page.goto(path)
      await page.locator(there).filter({ visible: true }).first().waitFor()
      await look(page, what)
    }
    await see('Needs you with a decision', '/needs', '[data-small-pictures] img')
    await see('chat with a decision', d.project, '[data-small-pictures] img')
    await see('thread with a decision', d.thread, '[data-panel] [data-decision]')
    for (const b of await page.locator('[data-step] > button').filter({ has: page.locator('[data-step-title]') }).all()) await b.click()
    await look(page, 'steps of the Designer')
    await see('decision', d.path, '[data-page=shown]')
    // Each frame stands for its width, and is never wider than its place.
    const frame = page.locator('[data-direction=A] iframe')
    expect(await frame.evaluate(f => [getComputedStyle(f).width, f.getBoundingClientRect().width <= f.parentElement!.getBoundingClientRect().width + 1])).toEqual(['1440px', true])
    await page.getByRole('button', { name: 'Pick A', exact: true }).click()
    await look(page, 'confirmation')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Neither, give feedback' }).click()
    await look(page, 'feedback')
    await page.keyboard.press('Escape')
    await see('files', `${d.project}/files`, '[data-result]')
    await see('a page as a file', `${d.project}/files?file=${at(files, 'design/direction-b.html')}`, '[data-page=shown]')
    await page.getByRole('button', { name: 'Raw text' }).click()
    await look(page, 'code of a page')
    await see('no such file', `${d.project}/files?file=none`, '[data-not-found]')
    await see('no such decision', `${d.project}/decide/none`, '[data-not-found]')
    await send(page, `/api/decisions/${d.id}/answer`, { pick: 'B' })
    await see('decided', d.path, '[data-page=shown]')
    await page.context().route(`${site.pagesOrigin}/**`, r => r.abort('connectionrefused'))
    await see('decided, second address off', d.path, '[data-page-off]')
  })
}

test('the pick works with the keyboard alone', async ({ page, site }) => {
  const d = await demoAsked(page, site)
  await page.goto(d.path)
  await untilShown(page)
  await expect(page.locator('[data-title]')).toBeFocused()
  const here = () => page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.tagName === 'IFRAME' ? `frame ${e.title}` : (e.getAttribute('aria-label') || e.innerText).trim() })
  const seen: string[] = []
  for (let i = 0; i < 40 && seen.at(-1) !== 'Pick B'; i++) {
    await page.keyboard.press('Tab')
    seen.push(await here())
  }
  // Both choices and the page itself, which scrolls with the arrow keys, can be reached.
  expect(seen).toContain('Pick A')
  expect(seen.at(-1)).toBe('Pick B')
  expect(seen.some(s => s.startsWith('frame Page A'))).toBe(true)
  await page.keyboard.press('Enter')
  const sure = page.getByRole('dialog')
  await expect(sure).toBeVisible()
  // Enter alone does not pick: the focus stands on the way back.
  await expect(sure.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sure).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Pick B', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sure.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-title]')).toHaveText('You picked B')
  await expect(page.locator('[data-title]')).toBeFocused()
})

test('files: the code of a page is text and runs nothing, versions and marks', async ({ page, site }) => {
  const d = await demoAsked(page, site)
  await page.goto(`${d.project}/files`)
  await expect(page.locator('[data-name="Waits for your answer"] [data-result]')).toHaveCount(2)
  await expect(page.locator('[data-name="In finished threads"] [data-result]')).toHaveCount(2)
  await page.locator('[data-result="design/direction-a.html"] a').first().click()
  await untilShown(page, 1)
  await page.getByRole('button', { name: 'Raw text' }).click()
  await expect(page.locator('[data-raw]')).toContainText('<!doctype html>')
  await expect(page.locator('[data-raw]')).toContainText('<style>')
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.locator('main').locator('style, script, main, [style*="url"]')).toHaveCount(0)
  // The script of the demo saves both again after "neither".
  await send(page, `/api/decisions/${d.id}/answer`, { pick: 'neither', feedback: 'Again' })
  const next = await untilAsked(page, 2)
  await expect(page.locator('[data-version]')).toHaveCount(2)
  await expect(page.locator('[data-old]')).toHaveText('Version 1, replaced by version 2')
  await page.getByRole('link', { name: 'Show the newest' }).click()
  await expect(page.locator('[data-old]')).toHaveCount(0)
  await expect(page.locator('[data-version="2"]')).toHaveAttribute('aria-current', 'true')
  await send(page, `/api/decisions/${next.id}/answer`, { pick: 'A' })
  await expect(page.locator('[data-file-state]')).toHaveText('Picked')
  await expect(page.locator('[data-version="1"] [data-status]')).toHaveText('Not picked')
})

/** All that a page says. Addresses of frames differ, because each has a link of its own. */
const shown = (page: Page) => page.evaluate(() => ({
  title: document.title, address: location.pathname, badge: document.querySelector('[data-count]')?.textContent ?? null, frames: document.querySelectorAll('[data-page=shown] iframe').length,
  marks: [...document.querySelectorAll('main [data-status]')].map(e => (e as HTMLElement).innerText), pictures: [...document.querySelectorAll('main img')].map(e => e.getAttribute('src')),
  text: document.querySelector('main')!.innerText.replace(/\b\d+:\d\d\b/g, 'T').replace(/\s+/g, ' '),
}))
async function sameAsFresh(page: Page, site: Site, browser: Browser, when: string): Promise<void> {
  const context = await browser.newContext({ baseURL: site.origin, viewport: page.viewportSize(), storageState: await page.context().storageState() })
  await expect(async () => {
    const fresh = await context.newPage()
    try {
      await fresh.goto(page.url())
      await expect(fresh.locator('main')).toBeVisible()
      await expect(fresh.locator('[data-loading], [data-page=loading]')).toHaveCount(0)
      expect(await shown(page), when).toEqual(await shown(fresh))
    } finally { await fresh.close() }
  }).toPass({ timeout: 45_000, intervals: [100, 300, 500] })
  await context.close()
}

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  withCamera(`${size}: the same as fresh after each cut`, async ({ page, site, outside, browser }) => {
    withCamera.setTimeout(240_000)
    await page.setViewportSize(viewport)
    outside!.answer = designStory()
    const id = await ready(page, site)
    await send(page, `/api/projects/${id}/posts`, { text: 'Design the landing page' })
    const d = await untilAsked(page)
    const check = (when: string) => sameAsFresh(page, site, browser, when)
    const cut = async (during: () => Promise<unknown>) => {
      await page.context().setOffline(true)
      await expect(page.locator('[data-offline]')).toBeVisible()
      await during()
      await page.context().setOffline(false)
      await expect(page.locator('[data-offline]')).toHaveCount(0)
    }
    const elsewhere = await (await browser.newContext({ baseURL: site.origin, storageState: await page.context().storageState() })).newPage()
    await elsewhere.goto('/needs')
    await page.goto(`${d.project}/files`)
    await cut(() => send(elsewhere, `/api/decisions/${d.id}/answer`, { pick: 'neither', feedback: 'Shorter' }).then(() => untilAsked(elsewhere, 2)))
    await check('files after a second round')
    const second = await untilAsked(page, 2)
    await page.goto(second.path)
    await untilShown(page)
    await check('decision')
    await site.stop('SIGKILL')
    await expect(page.locator('[data-offline]')).toBeVisible()
    await site.start()
    await tryNow(page)
    await expect(page.locator('[data-offline]')).toHaveCount(0)
    await check('decision after a crash')
    await page.goto(d.project)
    await expect(entry(page, DESIGN)).toHaveAttribute('data-state', 'needs_you')
    await cut(async () => { await send(elsewhere, `/api/decisions/${second.id}/answer`, { pick: 'A' }); await untilState(elsewhere, NEXT, 'done') })
    await expect(entry(page, NEXT)).toHaveAttribute('data-state', 'done')
    await check('chat after the pick')
    await page.goto(second.path)
    await expect(page.locator('[data-next]')).toBeVisible()
    await check('decided')
    await page.goto((await threadOf(page, DESIGN)).path)
    await expect(page.locator('[data-finished]')).toBeVisible()
    await check('thread of the Designer')
    await elsewhere.context().close()
  })
}
