// Plugins in the app: the menu, the install, an update, the end, and the guide for authors. The lock itself is in plugin-lock.test.ts.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import type { PluginsAnswer } from '../../server/src/api-types.ts'
import { TOOLS } from '../src/state/plugin-messages.ts'
import { ready, send } from './support/company.ts'
import { keyboard } from './support/keyboard.ts'
import { look } from './support/look.ts'
import { MORNING, PAGE, frameState, inCatalogue, inside, install, openPage, putBriefs, removePlugin, shelfOf } from './support/plugins.ts'
import { agentId, changeSkill, skillNamed } from './support/skills.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, tryNow, typeSignIn } from './support/test.ts'
import { pressAll, type Screen } from './support/walk.ts'

test.use({ program: 'shelf', timezoneId: 'Asia/Jakarta' })
/** A page that shows what it was told, with a button that marks a brief. */
const SCRIPT = `import { call, connect, newId, onData, onTheme } from './-/corpo.js'
const corpo = await connect()
const p = document.querySelector('#page')
const line = id => { const e = document.createElement('p'); e.id = id; p.append(e); return e }
line('tools').textContent = corpo.tools.join(' ')
line('theme').textContent = corpo.theme
line('zone').textContent = corpo.locale + ' ' + corpo.timeZone
line('changes').textContent = '0'
onTheme(t => { document.querySelector('#theme').textContent = t })
onData(() => { const e = document.querySelector('#changes'); e.textContent = String(Number(e.textContent) + 1) })
const b = document.createElement('button'); b.textContent = 'Mark'; p.append(b)
b.onclick = async () => { const { briefs } = await call('list_briefs'); call('mark_brief', { requestId: newId(), id: briefs[0].id, mark: 'useful' }).then(() => { line('said').textContent = 'saved' }, e => { line('said').textContent = e.code }) }
`
const sample = (more: object = {}) => ({ files: { [`${PAGE}main.js`]: SCRIPT }, part: { data: ['briefs.read', 'briefs.mark'], ...more } })
const row = (page: Page, id: string) => page.locator(`[data-plugin-row="${id}"]`)
const menu = (page: Page) => page.locator('[data-plugins-menu]')
const list = (page: Page) => page.locator('[data-submenu]')

test('the menu opens beside the rail by mouse, click and keyboard, and scrolls with 15 plugins', async ({ page, site }) => {
  const shelf = shelfOf(site)
  await signIn(page, site)
  for (let i = 0; i < 15; i++) {
    const id = shelf.put({ id: `p${i}`, more: { displayName: `Plugin ${String(15 - i).padStart(2, '0')}` }, skills: {} })
    await install(page, id)
  }
  shelf.put({ id: 'no-page', part: null, skills: { quiet: 'x' } })
  await install(page, 'no-page')
  await page.goto('/company')
  const links = list(page).getByRole('link')
  const names = ['All plugins', ...Array.from({ length: 15 }, (_, i) => `Plugin ${String(i + 1).padStart(2, '0')}`)]
  await menu(page).hover()
  await expect(links).toHaveText(names)
  // It stands beside the rail and not over it, and all of it can be reached.
  const at = await list(page).evaluate(e => { const r = e.getBoundingClientRect(); return { left: r.left, rest: innerHeight - r.bottom, scrolls: e.scrollHeight > e.clientHeight } })
  expect(at.left).toBeGreaterThanOrEqual(64)
  expect(at.rest).toBeGreaterThanOrEqual(0)
  await look(page, 'the submenu')
  await page.setViewportSize({ width: 1280, height: 500 })
  await page.mouse.move(700, 300)
  await expect(list(page)).toHaveCount(0)
  await menu(page).click()
  expect(await list(page).evaluate(e => e.scrollHeight > e.clientHeight)).toBe(true)
  await links.last().click()
  await expect(page).toHaveURL(/\/plugins\/p0\/page$/)
  await expect(list(page)).toHaveCount(0)
  await expect(menu(page)).toHaveAttribute('aria-current', 'page')

  // By keyboard: in, around, out, and in again.
  await page.goto('/company')
  await menu(page).focus()
  await page.keyboard.press('Enter')
  await expect(links.first()).toBeFocused()
  await page.keyboard.press('End')
  await expect(links.last()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(links.first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeFocused()
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/plugins\/p14\/page$/)

  await page.setViewportSize(PHONE)
  await page.goto('/company')
  await page.locator('[data-account]').click()
  await expect(list(page).getByRole('menuitem')).toHaveText(names)
  await look(page, 'the account menu')
  await list(page).getByRole('menuitem').last().click()
  await expect(page).toHaveURL(/\/plugins\/p0\/page$/)
})

test('damaged, changed between look and click, an update, and a skill that the owner changed', async ({ page, site }) => {
  const shelf = shelfOf(site)
  await signIn(page, site)
  shelf.put(sample({ publisher: 'Somebody' }))
  shelf.put({ id: 'broken' })
  writeFileSync(shelf.at(`broken/${PAGE}main.js`), 'other')
  await page.goto('/plugins')
  await expect(row(page, 'broken')).toContainText(/Damaged.*Its files are not the ones that were approved/s)
  await look(page, 'a damaged plugin in the list')
  await row(page, 'broken').getByRole('link').click()
  await expect(page.locator('[data-damaged]')).toContainText('cannot be installed')
  await expect(page.locator('[data-install]')).toHaveCount(0)
  await look(page, 'a damaged plugin')

  // It changes after the owner read it. Nothing is installed, and the page shows the new facts.
  await page.goto('/plugins/sample')
  await expect(page.locator('[data-name=About]')).toContainText('Somebody')
  // The page may ask again by itself at any time, so here it hears the old facts until the click.
  const old = await (await page.request.get('/api/catalogue')).json() as object
  await page.route('**/api/catalogue', r => r.fulfill({ json: old }))
  shelf.put({ ...sample({ publisher: 'Somebody else' }), version: '1.0.1' })
  page.on('request', r => { if (r.url().endsWith('/install')) void page.unroute('**/api/catalogue') })
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-changed]')).toContainText('Nothing was installed')
  await expect(page.locator('[data-name=About]')).toContainText(/1\.0\.1.*Somebody else/s)
  expect((await api<PluginsAnswer>(page, '/api/plugins')).plugins.some(p => p.id === 'sample')).toBe(false)
  await look(page, 'changed between look and click')
  // It changes again and the page follows by itself. A click that comes in that moment does not count.
  shelf.put({ ...sample({ publisher: 'A third one' }), version: '1.0.2' })
  await install(page, shelf.put({ id: 'other', skills: {} }))
  await expect(page.locator('[data-name=About]')).toContainText('A third one')
  await expect(page.locator('[data-install]')).toBeDisabled()
  await expect(page.locator('[data-install]')).toBeEnabled()
  await onNextPost(page, '**/install', r => r.abort())
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-name=About] [role=alert]')).toContainText('Not installed.')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-todo-title]')).toBeVisible()

  // The update says first what is new, and that it replaces what the owner wrote.
  const skill = await skillNamed(page, 'sample-skill')
  await changeSkill(page, skill.id, { body: 'My own words.' })
  shelf.put({ ...sample({ data: ['briefs.read', 'briefs.mark', 'schedules.read'] }), version: '2.0.0', skills: { 'sample-skill': 'Do it better.' } })
  await page.goto('/plugins')
  await expect(row(page, 'sample')).toContainText('Update ready')
  await row(page, 'sample').getByRole('link').click()
  await expect(page.locator('[data-new-access]')).toContainText('See the schedules of agents')
  await expect(page.locator('[data-new-access] li')).toHaveCount(1)
  await expect(page.locator('[data-replaces]')).toContainText('You changed the skill sample-skill')
  const order = await page.locator('[data-name=Update]').evaluate(e => [...e.querySelectorAll('[data-new-access], [data-replaces], [data-update]')].map(x => ['newAccess', 'replaces', 'update'].find(k => k in (x as HTMLElement).dataset)))
  expect(order).toEqual(['newAccess', 'replaces', 'update'])
  await look(page, 'an update')
  await page.locator('[data-update]').click()
  await expect(page.locator('[data-plugin-page]')).toHaveAttribute('data-plugin-state', 'installed')
  await expect(page.locator('[data-name=Access] li')).toHaveCount(3)
  expect((await skillNamed(page, 'sample-skill')).version).toBe(3)
})

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`an update, a loss of the server and the end, while the page is open, on a ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const shelf = shelfOf(site)
    shelf.put(sample())
    const project = await ready(page, site)
    await install(page, 'sample')
    const agent = await agentId(page, 'Researcher')
    await site.stop()
    putBriefs(site, project, agent, [{ title: 'One', intro: '', stories: [], at: Date.now() }])
    await site.start()
    const frame = await openPage(page, 'sample')
    await expect(frame.locator('#tools')).toHaveText('list_briefs get_brief mark_brief mark_story')
    await expect(frame.locator('#zone')).toHaveText('en-GB Asia/Jakarta')
    await expect(frame.locator('#theme')).toHaveText('dark')
    await look(page, 'a page of a plugin')

    // It hears of a change that was made elsewhere.
    const id = (await api<{ asOf: string, briefs: { id: string }[] }>(page, `/api/projects/${project}/briefs`)).briefs[0]!.id
    await send(page, `/api/plugins/sample/call`, {}).catch(() => {})
    await page.evaluate(async brief => { await fetch('/api/plugins/sample/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool: 'mark_brief', args: { requestId: 'from-elsewhere-0001', id: brief, mark: 'not useful' } }) }) }, id)
    await expect(frame.locator('#changes')).not.toHaveText('0')

    // An update asks for more. The page comes again, and may do more.
    shelf.put({ ...sample({ data: ['briefs.read', 'briefs.mark', 'schedules.read'] }), version: '2.0.0' })
    await install(page, 'sample')
    await expect(frame.locator('#tools')).toHaveText('list_briefs get_brief mark_brief mark_story my_schedules')
    await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')

    // The server goes away while a mark is on its way. The page says it, and when the page is gone, Corpo says it.
    await site.stop('SIGKILL')
    await expect(page.locator('[data-offline]')).toBeVisible()
    await site.start()
    await tryNow(page)
    await expect(page.locator('[data-offline]')).toHaveCount(0)
    await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')
    await expect(frame.locator('#tools')).toBeVisible()
    let arrived = () => {}
    const waits = new Promise<void>(done => { arrived = done })
    let drop = () => {}
    const dropped = new Promise<void>(done => { drop = done })
    await page.route('**/call', async r => { if (r.request().postDataJSON().tool !== 'mark_brief') return r.continue(); arrived(); await dropped; await r.abort() })
    await frame.getByRole('button', { name: 'Mark' }).click()
    await waits
    await page.locator('[data-about-plugin]').click()
    await expect(page).toHaveURL(/\/plugins\/sample$/)
    drop()
    await expect(page.locator('[data-unsaved]')).toContainText('Your last change on the page Sample was not saved.')
    await look(page, 'a change that was not saved')
    await page.unroute('**/call')
    await page.locator('[data-unsaved]').getByRole('button', { name: 'Save it now' }).click()
    await expect(page.locator('[data-unsaved]')).toHaveCount(0)
    expect((await api<{ asOf: string, briefs: { mark: string }[] }>(page, `/api/projects/${project}/briefs`)).briefs[0]!.mark).toBe('useful')

    // Removed from another tab: the page closes and says why, and the brief is still there.
    await openPage(page, 'sample')
    await removePlugin(page, 'sample')
    await expect(page.locator('[data-no-plugin-page]')).toContainText('This plugin was removed')
    await expect(page.locator('iframe')).toHaveCount(0)
    await look(page, 'a removed plugin')
    expect((await api<{ asOf: string, briefs: unknown[] }>(page, `/api/projects/${project}/briefs`)).briefs).toHaveLength(1)
  })

  test(`the example of the guide works as the guide says, on a ${size}`, async ({ page, site, trouble }) => {
    await page.setViewportSize(viewport)
    shelfOf(site).copy('docs/plugins/example', 'example')
    const project = await ready(page, site)
    await page.goto('/plugins/example')
    await expect(page.locator('[data-name=Access] li')).toHaveCount(2)
    await expect(page.locator('[data-name="Left out"]')).toHaveCount(0)
    await page.locator('[data-install]').click()
    await page.locator('[data-open-page]').click()
    const frame = inside(page)
    await expect(frame.locator('#page')).toHaveText('There is no brief yet.')
    const agent = await agentId(page, 'Researcher')
    await site.stop()
    putBriefs(site, project, agent, [1, 2].map(n => ({ title: `Brief ${n}`, intro: 'Short.', at: Date.now() - n * 1000, stories: [{ title: 'A story', address: 'https://story.example/1', source: 's', text: 't', why: 'w', topic: 'o' }] })))
    await site.start()
    await openPage(page, 'example')
    await expect(frame.locator('h1')).toHaveText('Brief 1')
    await frame.getByRole('button', { name: 'Useful' }).click()
    await expect(frame.locator('#count')).toHaveText('1 of 2')
    await expect(frame.getByRole('button', { name: 'Useful' })).toBeFocused()
    await look(page, 'the example')
    await page.context().route('https://story.example/**', r => r.fulfill({ body: 'x', contentType: 'text/html' }))
    const tab = page.context().waitForEvent('page')
    await frame.getByRole('link', { name: 'A story' }).click()
    await (await tab).close()
    trouble.elsewhere.length = 0
  })
}

test('the session ends while the page is open: the frame goes, and the mark waits for the same owner', async ({ page, site }) => {
  const shelf = shelfOf(site)
  shelf.put(sample())
  const project = await ready(page, site)
  await install(page, 'sample')
  const agent = await agentId(page, 'Researcher')
  await site.stop()
  putBriefs(site, project, agent, [{ title: 'One', intro: '', stories: [], at: Date.now() }])
  await site.start()
  const frame = await openPage(page, 'sample')
  // The list still comes. Then the session ends on the server, so the mark itself is what it refuses.
  await page.route('**/call', async r => {
    if (r.request().postDataJSON().tool === 'mark_brief') expect((await page.request.post('/api/sign-out', { headers: { origin: site.origin }, data: {} })).ok()).toBe(true)
    await r.continue()
  })
  await frame.getByRole('button', { name: 'Mark' }).click()
  await expect(page).toHaveURL(/sign-in/)
  await expect(page.locator('iframe')).toHaveCount(0)
  await page.unroute('**/call')
  await typeSignIn(page, site)
  await expect(page.locator('[data-unsaved]')).toContainText('was not saved')
  await page.locator('[data-unsaved]').getByRole('button', { name: 'Save it now' }).click()
  await expect(page.locator('[data-unsaved]')).toHaveCount(0)
  expect((await api<{ asOf: string, briefs: { mark: string }[] }>(page, `/api/projects/${project}/briefs`)).briefs[0]!.mark).toBe('useful')
})

test('the guide names every permission, every tool, every function and every field that there is', () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8')
  const guide = read('docs/plugins/README.md')
  for (const [permission, tools] of Object.entries(TOOLS)) for (const word of [permission, ...tools]) expect(guide).toContain(`\`${word}`)
  const functions = [...read('server/src/pages/corpo.js').matchAll(/export (?:async )?(?:function|const) (\w+)/g)].map(m => m[1]!)
  expect(functions.toSorted()).toEqual(['call', 'connect', 'newId', 'onData', 'onTheme', 'open'])
  for (const f of functions) expect(guide).toContain(`${f}(`)
  const css = read('server/src/pages/guide.css')
  for (const name of ['bar', 'part', 'card', 'inset', 'rows', 'num', 'quiet', 'small', 'read', 'data', 'ok', 'bad', 'ask']) { expect(guide).toContain(`\`${name}`.replace('`rows', 'class="rows')); expect(css).toContain(`.${name} `) }
  expect(read('server/src/pages/corpo.js').split('\n').length).toBeLessThan(200)
})

for (const [size, viewport] of [['1440', LAPTOP], ['1280', { width: 1280, height: 800 }], ['768', { width: 768, height: 1024 }], ['390', PHONE]] as const) {
  test(`every screen of a plugin with the longest texts has no dead button and nothing cut, at ${size}`, async ({ page, site }) => {
    test.setTimeout(300_000)
    await page.setViewportSize(viewport)
    const shelf = shelfOf(site)
    const long = (n: number) => 'Pflanzenbewaesserungsanlagenverordnung'.repeat(30).slice(0, n)
    const words = (n: number) => 'many words that go on '.repeat(200).slice(0, n).trim()
    const everything = {
      more: { displayName: long(80), description: words(500) }, version: long(60), skills: { [`a${'b'.repeat(60)}`]: 'x' }, files: { 'mcp.json': '{}', 'hooks.json': '{}' },
      part: { publisher: long(80), page: { title: long(60), script: 'main.js', styles: [] }, needs: [{ id: 'news-feeds', reason: long(200) }, { id: 'not-there', reason: words(200) }],
        services: [{ address: 'https://api.example.com', reason: words(200), key: long(60) }], programs: [{ name: long(60), version: long(40), reason: words(200) }], schedule: { title: long(120), instructions: words(4000), time: '06:00', days: [1, 3, 5], minutes: 1440, dollars: 100 } },
    }
    shelf.put({ id: 'longest', ...everything })
    shelf.put({ id: 'update', ...everything, skills: {} })
    shelf.morning()
    await ready(page, site)
    await install(page, 'update')
    await install(page, MORNING)
    shelf.put({ id: 'update', ...everything, version: '2', part: { ...everything.part, data: ['briefs.read'] }, skills: {} })
    const screens: Screen[] = [
      ['list', '/plugins', '[data-plugin-row=longest]'], ['before', '/plugins/longest', '[data-install]'], ['update', '/plugins/update', '[data-update]'], ['after', `/plugins/${MORNING}`, '[data-todo-title]'],
      ['menu of a plugin', `/plugins/${MORNING}`, '[data-todo-title]', () => page.locator('[data-more]').click()],
    ]
    for (const [name, path, there] of screens.slice(0, 4)) {
      await page.goto(path)
      await page.locator(there).first().waitFor()
      await look(page, `longest ${name}`)
      const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter(e => e.checkVisibility() && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('.truncate, svg, .sr-only, select') && !e.querySelector('.truncate, .sr-only')).map(e => `${e.tagName} ${e.textContent!.trim().slice(0, 40)}`))
      expect.soft(cut, name).toEqual([])
    }
    if (size !== '1440' && size !== '390') return
    await page.route(/\/api\/(plugins\/.*\/(install|remove)|sign-out)$/, r => r.abort())
    const { dead, pressed } = await pressAll(page, screens, true)
    expect(dead).toEqual([])
    expect(pressed).toBeGreaterThan(20)
  })
}

test('the keyboard goes into the page, through it and out again, and Escape leads to the bar', async ({ page, site }) => {
  shelfOf(site).put(sample())
  await signIn(page, site)
  await install(page, 'sample')
  const frame = await openPage(page, 'sample')
  const mark = frame.getByRole('button', { name: 'Mark' })
  const { tabTo, hidden } = keyboard(page)
  await page.locator('body').press('Home')
  await tabTo('About the plugin sample')
  // On the way from the bar to the page.
  for (let i = 0; i < 5 && !await mark.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
  await expect(mark).toBeFocused()
  await expect(page.locator('[data-inside]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Back to the plugins' })).toBeFocused()
  await expect(page.locator('[data-inside]')).toBeHidden()
  expect(hidden).toEqual([])
  // Back with Shift and Tab from the page.
  await page.locator('[data-about-plugin]').focus()
  for (let i = 0; i < 5 && !await mark.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
  for (let i = 0; i < 5 && !await page.locator('[data-about-plugin]').evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Shift+Tab')
  await expect(page.locator('[data-about-plugin]')).toBeFocused()
  await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')
})

test('no page opens in Firefox, where the lock was not tried, also when the plugin says it is from Corpo', async ({ page, site }) => {
  const shelf = shelfOf(site)
  await signIn(page, site)
  shelf.put({ id: 'claims', ...sample({ publisher: 'Corpo' }) })
  await install(page, 'claims')
  await openPage(page, 'claims')
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0' }))
  await page.goto('/plugins/claims/page')
  await expect(page.locator('[data-untried]')).toContainText('in Firefox yet')
  await expect(page.locator('iframe')).toHaveCount(0)
})

test('remove asks, says what stays, and takes the skill only with the box', async ({ page, site }) => {
  const shelf = shelfOf(site)
  await signIn(page, site)
  for (const [id, withSkill] of [['first', false], ['second', true]] as const) {
    shelf.put({ id })
    await install(page, id)
    await page.goto(`/plugins/${id}`)
    await page.locator('[data-more]').click()
    await page.locator('[data-remove]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Your briefs and your schedules stay.')
    await expect(page.locator('[data-with-skills]')).toHaveAttribute('aria-checked', 'false')
    if (withSkill) await page.locator('[data-with-skills]').click()
    await look(page, `remove ${withSkill}`)
    await dialog.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page).toHaveURL(/\/plugins$/)
    await expect(row(page, id)).toHaveCount(1)
    await expect.poll(async () => (await inCatalogue(page, id)).installed).toBeNull()
    expect(await skillNamed(page, `${id}-skill`) !== undefined).toBe(!withSkill)
  }
})
