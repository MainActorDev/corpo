// A page that wants to do harm, shown as Corpo shows the pages of the Designer: from the second address, in a frame of the
// signed-in app, in a real browser. It is put into the data folder by hand, because save_direction would never take it.
import type { Page } from '@playwright/test'
import type { PageLinkAnswer } from '../../server/src/api-types.ts'
import { HARM, inDatabase, keep, startStranger, stopStranger, whole, type Stranger } from './support/hostile.ts'
import { expect, signIn, test as base, untilState } from './support/test.ts'

const test = base.extend<{ stranger: Stranger }>({
  stranger: async ({}, use) => {
    const s = await startStranger()
    await use(s)
    stopStranger(s)
  },
  // These pages break the rules on purpose, and the browser says so in the console.
  trouble: async ({}, use) => { await use({ rules: [], errors: [], elsewhere: [], network: [] }) },
})

let made = 0
/** Saves the page as a direction of the first task. Returns the id of its version. */
function plant(dir: string, html: string): string {
  const id = `planted-${++made}`
  const { sha, size } = keep(dir, html)
  inDatabase(dir, db => {
    const run = db.prepare('select r.id run, r.task_id task, t.project_id project from run r join task t on t.id=r.task_id limit 1').get() as { run: string; task: string; project: string }
    db.prepare('insert into file(id,project_id,path) values(?,?,?)').run(`file-${id}`, run.project, `design/${id}.html`)
    db.prepare('insert into file_version(id,file_id,version,sha256,size,task_id,run_id,created_at) values(?,?,1,?,?,?,?,1)').run(id, `file-${id}`, sha, size, run.task, run.run)
    db.prepare(`insert into direction(file_version_id,task_id,letter,name,line) values(?,?,'A','x','x')`).run(id, run.task)
  })
  return id
}
const linkTo = async (page: Page, id: string) => await (await page.request.get(`/api/pages/${id}`)).json() as PageLinkAnswer

async function show(page: Page, url: string): Promise<void> {
  await page.evaluate(async src => {
    document.querySelector('#test-frame')?.remove()
    const frame = Object.assign(document.createElement('iframe'), { id: 'test-frame', src })
    frame.style.cssText = 'position:fixed;inset:0;width:600px;height:400px;z-index:9999;background:white'
    await new Promise(done => { frame.onload = done; document.body.append(frame) })
  }, url)
}

/** Another tab of the same browser goes to the same server, one page after the other. What the hostile page started is there before. */
async function settle(tab: Page, s: Stranger): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const mark = `/mark-${++made}`
    s.pages.set(mark, whole('<link rel="icon" href="data:,">'))
    await tab.goto(s.origin + mark)
  }
}

test('a hostile page reaches nobody, and the same page without the headers does', async ({ page, site, stranger, context }) => {
  test.setTimeout(180_000)
  await signIn(page, site)
  await untilState(page, 'Compare landing page tools', 'done')
  const home = page.url()
  const cookies = await context.cookies()
  expect(cookies.map(c => c.name)).toEqual(['corpo'])

  const tab = await context.newPage()
  for (const [name, html, click] of HARM) {
    const { url } = await linkTo(page, plant(site.dir, whole(html(stranger.origin))))
    await show(page, url)
    const frame = page.frameLocator('#test-frame')
    await expect(frame.locator('#seen'), name).toBeVisible()
    if (click) await frame.locator('#go').click()
    await settle(tab, stranger)
    expect(stranger.heard, name).toEqual([])
    expect(page.url(), name).toBe(home)
    expect(context.pages(), name).toHaveLength(2)
  }
  // The positive control: the same pages in the same kind of frame, but as an ordinary server would send them.
  const plain = tab
  for (const [i, [name, html, click]] of HARM.entries()) {
    stranger.pages.set('/outer', `<!doctype html><title>x</title><iframe id="test-frame" src="/plain-${i}"></iframe>`)
    stranger.pages.set(`/plain-${i}`, whole(html(stranger.origin)))
    stranger.heard.length = 0
    await plain.goto(`${stranger.origin}/outer`)
    if (click) await plain.frameLocator('#test-frame').locator('#go').click()
    await expect.poll(() => stranger.heard.length, { message: `the control for ${name}` }).toBeGreaterThan(0)
  }
})

test('no page of another address can hold it, and it never gets or sets a cookie', async ({ page, site, stranger, context }) => {
  await signIn(page, site)
  await untilState(page, 'Compare landing page tools', 'done')
  const { url } = await linkTo(page, plant(site.dir, whole('')))
  const res = await page.request.get(url)
  expect([res.status(), res.headers()['set-cookie']]).toEqual([200, undefined])
  await show(page, url)
  await expect(page.frameLocator('#test-frame').locator('#seen')).toBeVisible()

  stranger.pages.set('/holds', `<!doctype html><title>x</title><iframe id="test-frame" src="${url}"></iframe>`)
  const other = await context.newPage()
  await other.goto(`${stranger.origin}/holds`)
  await expect(other.frameLocator('#test-frame').locator('#seen')).toHaveCount(0)

  // The app shows no other address in a frame.
  stranger.pages.set('/foreign', whole(''))
  await show(page, `${stranger.origin}/foreign`)
  await expect(page.frameLocator('#test-frame').locator('#seen')).toHaveCount(0)
  // A changed link shows the refusal and not the page.
  expect((await page.request.get(url.replace(/sign=.{4}/, 'sign=AAAA'))).status()).toBe(403)
  expect((await page.request.get(url.split('?')[0]!)).status()).toBe(403)
})
