// The frame of a page in the real app: what it cannot do, and what happens when its link or its address does not work.
import type { Page } from '@playwright/test'
import type { PageLinkAnswer } from '../../server/src/api-types.ts'
import { asked, frameOf, test as base, untilShown } from './support/design.ts'
import { HARM, replacePage, startStranger, stopStranger, whole, type Stranger } from './support/hostile.ts'
import { expect, tryNow } from './support/test.ts'

const test = base.extend<{ stranger: Stranger }>({
  stranger: async ({}, use) => {
    const s = await startStranger()
    await use(s)
    stopStranger(s)
  },
  // These pages break the rules on purpose, and the browser says so in the console.
  trouble: async ({}, use) => { await use({ rules: [], errors: [], elsewhere: [], network: [] }) },
})
/** Everything that the browser started before is there when this has come back. */
async function settle(page: Page, s: Stranger): Promise<void> {
  const tab = await page.context().newPage()
  for (let i = 0; i < 3; i++) {
    s.pages.set(`/mark-${i}`, whole('<link rel="icon" href="data:,">'))
    await tab.goto(`${s.origin}/mark-${i}`)
  }
  await tab.close()
}

/** What can be pressed fills the whole page, so that a press in the middle of the frame meets it. */
const large = '<style>#go{position:fixed;inset:0;width:100%;height:100%;opacity:.1}</style>'
async function press(page: Page, asks: () => number): Promise<void> {
  const before = asks()
  // On a busy computer the browser can lose a press that comes just after the frame was loaded, so it is pressed until it counts.
  await expect(async () => {
    const box = (await page.locator('[data-direction=A] iframe').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    // It was really pressed: it has the focus now, or the frame tried to leave and its page was loaded again.
    await expect.poll(async () => asks() > before || await frameOf(page, 'A').locator('#go:focus').count() === 1, { timeout: 3000 }).toBe(true)
  }).toPass({ timeout: 30_000 })
}

test('a hostile page in the place of a direction does nothing to the app', async ({ page, site, outside, stranger }) => {
  test.setTimeout(240_000)
  const d = await asked(page, site, outside!)
  const [a] = (await d.answer()).decision.directions
  let asks = 0
  page.on('request', r => { if (r.url().includes('/api/pages/')) asks++ })
  for (const [name, html, click] of HARM) {
    replacePage(site.dir, a.versionId, whole((click ? large : '') + html(stranger.origin)))
    await page.goto(d.path)
    await expect(frameOf(page, 'A').locator('#seen'), name).toBeVisible()
    if (click) await press(page, () => asks)
    await settle(page, stranger)
    expect(stranger.heard, name).toEqual([])
    expect(new URL(page.url()).pathname, name).toBe(d.path)
    expect(page.context().pages(), name).toHaveLength(1)
    // The question is still there, and nobody picked.
    await expect(page.getByRole('button', { name: 'Pick A', exact: true }), name).toBeVisible()
  }
  expect((await d.answer()).open).toBe(true)
})

test('the frame alone stops a page, also when the second address has lost its headers, and without the frame it gets through', async ({ page, site, outside, stranger }) => {
  test.setTimeout(150_000)
  const d = await asked(page, site, outside!)
  const attack = `<script>document.documentElement.dataset.ran = 'yes'; try { parent.document.title = 'taken' } catch {}; top.location = '${stranger.origin}/takeover'</script>`
  const link = `<a id="go" target="_top" href="${stranger.origin}/top">Go</a>`
  const form = `<form action="${stranger.origin}/form"><button id="go">Send</button></form>`
  let what = link
  // The page comes as an ordinary server would send it. Now only the frame protects the app.
  await page.context().route(`${site.pagesOrigin}/**`, r => r.fulfill({ contentType: 'text/html', body: whole(large + attack + what + '<iframe hidden></iframe>') }))
  await page.goto(d.path)
  await untilShown(page)
  const title = await page.title()
  const frame = page.locator('[data-direction=A] iframe')
  expect(await frame.evaluate(f => [f.getAttribute('sandbox'), f.getAttribute('referrerpolicy'), !!f.getAttribute('title')])).toEqual(['', 'no-referrer', true])
  // The app cannot look into the frame either, so nothing of the page can end up in the app.
  expect(await frame.evaluate(f => (f as HTMLIFrameElement).contentDocument)).toBeNull()
  await expect(page.locator('main #seen')).toHaveCount(0)
  await expect(frameOf(page, 'A').locator('html[data-ran]')).toHaveCount(0)
  await press(page, () => 0)
  what = form
  await page.reload()
  await untilShown(page)
  await press(page, () => 0)
  await settle(page, stranger)
  expect(stranger.heard).toEqual([])
  expect([new URL(page.url()).pathname, await page.title()]).toEqual([d.path, title])

  // The control: the same page in a frame of the same app, without the sandbox. Its script or its link takes the whole window.
  what = link
  await page.evaluate(src => {
    const free = Object.assign(document.createElement('iframe'), { src, id: 'free' })
    free.style.cssText = 'position:fixed;inset:0;width:600px;height:400px;z-index:9999;background:white'
    document.body.append(free)
  }, `${site.pagesOrigin}/page/x`)
  // Its script may take the window at once, before anybody can look into the frame. Where the browser stops that, the click does it.
  await expect(async () => {
    if (stranger.heard.length === 0) await page.mouse.click(300, 200)
    await expect.poll(() => stranger.heard.join(), { timeout: 2000 }).toMatch(/\/(top|takeover)/)
  }).toPass({ timeout: 30_000 })
})

test('a link that no longer works is renewed by itself', async ({ page, site, outside }) => {
  const d = await asked(page, site, outside!)
  const asks: string[] = []
  const loads: number[] = []
  page.on('response', r => { if (r.url().startsWith(site.pagesOrigin)) loads.push(r.status()) })
  // The first link of each page is ten minutes old when the frame uses it.
  await page.route('**/api/pages/*', async r => {
    const first = !asks.includes(r.request().url())
    asks.push(r.request().url())
    const res = await r.fetch()
    const link = await res.json() as PageLinkAnswer
    await r.fulfill({ json: first ? { url: link.url.replace(/until=\d+/, `until=${Date.now() - 1}`), until: Date.now() - 1 } : link })
  })
  await page.goto(d.path)
  await untilShown(page)
  await expect(frameOf(page, 'A').locator('#seen')).toHaveText('Page A of round 1')
  expect(asks).toHaveLength(4)
  expect(loads.sort()).toEqual([200, 200, 403, 403])
  // A page that is loaded again later asks for a new link, and never uses the old one.
  await page.getByRole('button', { name: 'Only A', exact: true }).click()
  await expect(page.locator('[data-direction=B]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Side by side' }).click()
  await untilShown(page)
  expect(asks).toHaveLength(5)
  // The width changes without loading anything.
  await page.getByRole('group', { name: 'Screen' }).getByRole('button', { name: 'Phone' }).click()
  await expect(page.locator('[data-direction=A] iframe')).toHaveCSS('width', '390px')
  await page.getByRole('group', { name: 'Screen' }).getByRole('button', { name: 'Laptop' }).click()
  await expect(page.locator('[data-direction=A] iframe')).toHaveCSS('width', '1440px')
  expect(asks).toHaveLength(5)
})

test('after a restart of the server, whose old links are void, a page opens again', async ({ page, site, outside }) => {
  const d = await asked(page, site, outside!)
  await page.goto(d.path)
  await untilShown(page)
  await site.stop('SIGKILL')
  await expect(page.locator('[data-offline]')).toBeVisible()
  await page.getByRole('button', { name: 'Only B', exact: true }).click()
  await page.getByRole('button', { name: 'Side by side' }).click()
  // The page that is still on the screen stays. The other one cannot come now.
  await expect(page.locator('[data-direction=A] [data-page-off]')).toContainText('The server cannot be reached.')
  await expect(page.locator('[data-direction=B] [data-page=shown]')).toBeVisible()
  await site.start()
  await tryNow(page)
  await untilShown(page)
  await expect(frameOf(page, 'A').locator('#seen')).toBeVisible()
})

test('the second address is off: plain words, the pictures of the camera, and another try', async ({ page, site, outside }) => {
  const d = await asked(page, site, outside!)
  let off = true
  await page.context().route(`${site.pagesOrigin}/**`, r => off ? r.abort('connectionrefused') : r.continue())
  await page.goto(d.path)
  const a = page.locator('[data-direction=A]')
  await expect(a.locator('[data-page-off]')).toContainText('The second address of Corpo does not answer, so the page cannot be shown.')
  await expect(page.locator('iframe')).toHaveCount(0)
  const picture = a.getByRole('img', { name: 'Picture of Page A, One day on paper' })
  await expect(picture).toBeVisible()
  expect(await picture.evaluate(i => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(300)
  // He can still pick from the pictures.
  await expect(page.getByRole('button', { name: 'Pick A', exact: true })).toBeEnabled()
  off = false
  await a.getByRole('button', { name: 'Try again' }).click()
  await expect(frameOf(page, 'A').locator('#seen')).toBeVisible()
  await expect(page.locator('[data-direction=B] [data-page-off]')).toBeVisible()
})
