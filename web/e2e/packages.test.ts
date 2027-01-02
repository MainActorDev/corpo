// Plugins from a file: choosing one, reading everything before the install, the yes for a skill of his own, and updates.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { PluginsAnswer } from '../../server/src/api-types.ts'
import { ready, send } from './support/company.ts'
import { look } from './support/look.ts'
import { chooseFolder, chooseZip, copyOf, sendPackage, systemZip, zipOf } from './support/packages.ts'
import { frameState, inCatalogue, install, removePlugin } from './support/plugins.ts'
import { agentId, give, skillNamed, skillOf, writeSkill } from './support/skills.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, tryNow, typeSignIn } from './support/test.ts'

test.use({ program: 'real', timezoneId: 'Asia/Jakarta' })

const row = (page: Page, id: string) => page.locator(`[data-plugin-row="${id}"]`)
const installed = async (page: Page, id: string) => (await api<PluginsAnswer>(page, '/api/plugins')).plugins.find(p => p.id === id)
const says = (page: Page) => page.locator('[data-choose-problem]')
async function toPlugins(page: Page, size: string): Promise<void> {
  const hasPages = (await api<PluginsAnswer>(page, '/api/plugins')).plugins.some(p => p.page)
  if (size === 'phone') {
    await page.goto('/')
    await page.locator('[data-account]').click()
    await page.getByRole('menuitem', { name: hasPages ? 'All plugins' : 'Plugins', exact: true }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
  } else if (hasPages) {
    await page.locator('[data-plugins-menu]').click()
    await page.locator('[data-submenu]').getByRole('link', { name: 'All plugins' }).click()
  } else { await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click() }
}

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  for (const way of ['a folder', 'a .zip file of the system'] as const) {
    test(`the example of the guide from ${way}: add, read, install, open, update, remove and add again, all by clicks on a ${size}`, async ({ page, site }) => {
      test.setTimeout(150_000)
      await page.setViewportSize(viewport)
      await ready(page, site)
      const dir = copyOf('docs/plugins/example')
      // A Mac leaves this in every folder that was opened.
      writeFileSync(join(dir, '.DS_Store'), 'x')
      const choose = () => way === 'a folder' ? chooseFolder(page, dir) : chooseZip(page, systemZip(dir))
      await toPlugins(page, size)
      await look(page, 'the list with the button')
      await page.locator('[data-add-plugin]').click()
      await expect(page).toHaveURL(/\/plugins\/add$/)
      await expect(page.getByRole('button', { name: 'Choose a folder' })).toBeFocused()
      await expect(page.locator('[data-choose]')).toContainText('Nothing is installed yet')
      await look(page, 'choosing')
      const types: string[] = []
      page.on('request', r => { if (r.url().includes('/api/packages?')) types.push(r.headers()['content-type']!) })
      await choose()

      // Everything can be read, and nothing is installed.
      await expect(page).toHaveURL(/\/plugins\/example$/)
      expect(types).toEqual(['application/zip'])
      const warning = page.locator('[data-nobody-checked]')
      await expect(warning.getByRole('heading')).toBeFocused()
      await expect(warning).toContainText('Nobody checked this plugin')
      await expect(warning).toContainText('It says it is from You')
      await expect(warning).toContainText('An agent follows the text of a skill, and the page sees what you allow here.')
      await expect(warning).toContainText(way === 'a folder' ? 'From example, waiting since today' : 'From example.zip, waiting since today')
      await expect(warning).toContainText('After 7 days')
      const order = await page.locator('[data-plugin-page]').evaluate(e => [...e.querySelectorAll('[data-nobody-checked], [data-install]')].map(x => 'install' in (x as HTMLElement).dataset ? 'install' : 'warning'))
      expect(order).toEqual(['warning', 'install'])
      await expect(page.locator('[data-name=Access] li')).toHaveCount(2)
      expect(await installed(page, 'example')).toBeUndefined()
      await page.getByRole('button', { name: 'Read the text of example-tone' }).click()
      await expect(page.locator('[data-text]')).toContainText('The most important thing first.')
      await look(page, 'before the install of a file')

      // The list knows it, and leads back to it.
      await toPlugins(page, size)
      await expect(page.locator('[data-name="Ready to install"]').locator(row(page, 'example'))).toContainText(/Waits for you.*From a file/s)
      await look(page, 'the list with a file that waits')
      await row(page, 'example').getByRole('link').click()
      await page.locator('[data-install]').click()
      await expect(page.locator('[data-todo-title]')).toBeFocused()
      await expect(page.locator('[data-nobody-checked]')).toHaveCount(0)
      expect(await installed(page, 'example')).toMatchObject({ version: '1.0.0', origin: 'file' })
      await page.locator('[data-open-page]').click()
      await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')

      // Version 2 asks for more.
      const plugin = JSON.parse(readFileSync(join(dir, 'plugin.json'), 'utf8'))
      plugin.version = '2.0.0'
      plugin.extensions['io.github.mainactordev.corpo'].data.push('schedules.read')
      writeFileSync(join(dir, 'plugin.json'), JSON.stringify(plugin))
      await page.locator('[data-about-plugin]').click()
      await page.locator('[data-more]').click()
      await page.getByRole('menuitem', { name: 'Add a newer version' }).click()
      await expect(page).toHaveURL(/\/plugins\/add\?for=example$/)
      await expect(page.locator('[data-choose]')).toContainText('A newer version of Example')
      await choose()
      await expect(page.locator('[data-versions]')).toHaveText('You have version 1.0.0 now.')
      await expect(page.locator('[data-nobody-checked]')).toContainText('Corpo cannot know whether it is from the same maker')
      await expect(page.locator('[data-new-access] li')).toContainText(['See the schedules of agents'])
      const steps = await page.locator('[data-plugin-page]').evaluate(e => [...e.querySelectorAll('[data-nobody-checked], [data-new-access], [data-update]')].map(x => ['nobodyChecked', 'newAccess', 'update'].find(k => k in (x as HTMLElement).dataset)))
      expect(steps).toEqual(['nobodyChecked', 'newAccess', 'update'])
      await look(page, 'an update from a file')
      await toPlugins(page, size)
      await expect(page.locator('[data-name=Installed]').locator(row(page, 'example'))).toContainText(/Update ready.*From a file/s)
      await row(page, 'example').getByRole('link').click()
      await page.getByRole('button', { name: 'Allow this and update' }).click()
      await expect(page.locator('[data-plugin-page]')).toHaveAttribute('data-plugin-state', 'installed')
      await expect(page.locator('[data-todo-title]')).toBeFocused()
      await expect(page.locator('[data-gone]')).toHaveCount(0)
      await expect(page.locator('[data-name=Access] li')).toHaveCount(3)

      await page.locator('[data-more]').click()
      await page.locator('[data-remove]').click()
      await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(page).toHaveURL(/\/plugins$/)
      await expect(row(page, 'example')).toHaveCount(0)
      await page.locator('[data-add-plugin]').click()
      await choose()
      await page.locator('[data-install]').click()
      await expect(page.locator('[data-todo-title]')).toBeVisible()
      expect(await installed(page, 'example')).toMatchObject({ version: '2.0.0', origin: 'file' })
    })
  }

  test(`a skill that he has is replaced only with a yes of its own, on a ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    await ready(page, site)
    const mine = '# Tone\n\nShort sentences.\nNo jokes.\n'
    const id = await writeSkill(page, { name: 'tone', body: mine, files: [{ path: 'words.md', text: 'Say "task".\n' }] })
    await give(page, id, 'Researcher', { use: 'always' })
    await give(page, id, 'Designer', { use: 'fits' })
    const made = { id: 'voice', skills: { tone: '# Tone\n\nShort sentences.\nMany jokes.' }, files: { 'skills/tone/logo.png': Buffer.from([0x89, 0x50, 0xff, 0xfe]) } }
    await page.goto('/plugins/add')
    await chooseZip(page, zipOf(made))

    const box = page.locator('[data-replace=tone]')
    const check = box.getByRole('checkbox', { name: 'Replace my text of the skill tone' })
    await expect(box).toContainText('Researcher uses it always. Designer uses it when it fits.')
    await expect(check).toHaveAttribute('aria-checked', 'false')
    await expect(page.locator('[data-install]')).toBeDisabled()
    await expect(page.locator('[data-install-waits]')).toHaveText('Install waits until you allow it to replace your text of tone.')
    await look(page, 'the yes for a skill')

    // Both texts, file by file.
    await page.getByRole('button', { name: 'Read the text of tone' }).click()
    const texts = page.locator('[data-skill-texts]')
    await expect(texts.locator('[data-line=old]')).toContainText(['No jokes.'])
    await expect(texts.locator('[data-line=new]')).toContainText(['Many jokes.'])
    await expect(texts.locator('[data-file="SKILL.md"]')).toContainText('Differs from yours')
    await expect(texts.locator('[data-file="words.md"]')).toContainText('Only in yours')
    await expect(texts.locator('[data-left-out="logo.png"]')).toHaveText(/Not a text, left out\s*4 B/)
    await look(page, 'comparing')
    await texts.getByRole('button', { name: 'Your text' }).click()
    await expect(texts.locator('[data-text]')).toContainText('No jokes.')
    await expect(texts.locator('[data-text]')).not.toContainText('Many jokes.')
    await texts.getByRole('button', { name: 'New text' }).click()
    await expect(texts.locator('[data-text]')).toContainText('Many jokes.')
    await texts.locator('[data-file="words.md"]').click()
    await expect(texts.locator('[data-text]')).toContainText('Say "task".')

    // Thrown away: nothing of his changed.
    await check.click()
    await expect(page.locator('[data-install]')).toBeEnabled()
    await page.locator('[data-throw-away]').click()
    await expect(page).toHaveURL(/\/plugins$/)
    await expect(page.locator('[data-note]')).toContainText('voice was thrown away. Nothing of it was installed')
    await expect(page.locator('[data-note]')).toBeFocused()
    await expect(row(page, 'voice')).toHaveCount(0)
    await look(page, 'the list after throwing away')
    expect((await skillOf(page, id)).version).toBe(1)

    // The same file again, now with the yes. Another agent that gets the skill meanwhile takes the yes back.
    await page.locator('[data-add-plugin]').click()
    await chooseZip(page, zipOf(made))
    await expect(check).toHaveAttribute('aria-checked', 'false')
    await check.click()
    await send(page, `/api/skills/${id}/agents/${await agentId(page, 'Designer')}`, { on: true, use: 'always', values: {} })
    await expect(box).toContainText('Researcher and Designer use it always.')
    await expect(check).toHaveAttribute('aria-checked', 'false')
    await expect(box.getByRole('alert')).toContainText('say it again')
    await check.press('Space')
    let sent: { replace?: string[] } = {}
    page.on('request', r => { if (r.url().endsWith('/install')) sent = r.postDataJSON() })
    await page.locator('[data-install]').click()
    await expect(page.locator('[data-todo-title]')).toBeFocused()
    expect(sent.replace).toEqual(['tone'])
    const now = await skillOf(page, id)
    expect([now.version, now.body.trim()]).toEqual([2, made.skills.tone])
    expect(now.agents.filter(a => a.on).map(a => a.use)).toEqual(['always', 'always'])
  })
}

test('an update asks again for a skill that he changed since, and an older version says so', async ({ page, site }) => {
  await signIn(page, site)
  await sendPackage(page, { version: '2.0.0' })
  await install(page, 'sample')
  const skill = await skillNamed(page, 'sample-skill')
  await sendPackage(page, { version: '1.0.0', skills: { 'sample-skill': 'Do it.', second: 'x' }, files: { 'hooks.json': '{}' } })
  await page.goto('/plugins/sample')
  await expect(page.locator('[data-older]')).toHaveText('This is older than what you have.')
  await expect(page.locator('[data-new-notes]')).toContainText('hooks.json')
  await expect(page.locator('[data-replace]')).toHaveCount(0)
  await expect(page.locator('[data-update]')).toBeEnabled()
  // He writes into the skill in another window, and the package has another text for it now.
  await send(page, `/api/skills/${skill.id}`, { basedOn: 1, draft: { name: 'sample-skill', description: 'Mine.', body: 'My words.', files: [], settings: [], broken: null } })
  await expect(page.locator('[data-changed]')).toContainText('changed while you looked at it')
  await sendPackage(page, { version: '3.0.0', skills: { 'sample-skill': 'Do it better.' } })
  await expect(page.locator('[data-replace=sample-skill]')).toContainText('No agent uses it now.')
  await expect(page.locator('[data-older]')).toHaveCount(0)
  await expect(page.locator('[data-install-waits]')).toContainText('The update waits')
  await expect(page.locator('[data-update]')).toBeDisabled()
  await page.getByRole('checkbox').click()
  await page.locator('[data-update]').click()
  await expect(page.locator('[data-plugin-page]')).toHaveAttribute('data-plugin-state', 'installed')
  expect((await skillOf(page, skill.id)).body.trim()).toBe('Do it better.')

  // Exactly what is installed: nothing to do. Another plugin instead of an update: it says so.
  await page.goto('/plugins/add?for=sample')
  await chooseZip(page, zipOf({ version: '3.0.0', skills: { 'sample-skill': 'Do it better.' } }))
  await expect(page.locator('[data-nothing-new]')).toContainText('You have exactly this version already')
  await expect(page.locator('[data-nothing-new] h3')).toBeFocused()
  await look(page, 'nothing new')
  await page.locator('[data-throw-away]').click()
  await expect(page.locator('[data-note]')).toContainText('Version 3.0.0 stays installed.')
  await page.goto('/plugins/add?for=sample')
  await chooseZip(page, zipOf({ id: 'stranger', skills: {} }))
  await expect(page).toHaveURL(/\/plugins\/stranger$/)
  await expect(page.locator('[data-other-plugin]')).toContainText('This is another plugin than sample. It does not update sample')
  await look(page, 'another plugin')
  expect(await installed(page, 'sample')).toMatchObject({ version: '3.0.0' })
})

test('two windows: one installs, replaces or throws away while the other one reads', async ({ page, site, context }) => {
  await ready(page, site)
  const id = await writeSkill(page, { name: 'tone' })
  await sendPackage(page, { skills: { tone: 'First text.' } })
  const other = await context.newPage()
  await other.goto('/plugins')
  await page.goto('/plugins/sample')
  await page.getByRole('button', { name: 'Read the text of tone' }).click()
  await expect(page.locator('[data-line=new]')).toContainText(['First text.'])
  await page.getByRole('checkbox').click()
  await expect(page.locator('[data-install]')).toBeEnabled()

  // Another package takes its place. The yes is gone, the page says it, and the text is the one of the new package.
  await sendPackage(other, { version: '1.1.0', skills: { tone: 'Second text.' } })
  await expect(page.locator('[data-changed]')).toContainText('changed while you looked at it')
  await expect(page.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('[data-install]')).toBeDisabled()
  await expect(page.locator('[data-line=new]')).toContainText(['Second text.'])

  // Texts of another package never stand on this page: they are asked for again.
  const texts = await (await page.request.get('/api/packages/sample/skills')).text()
  await page.reload()
  await page.locator('[data-install]').waitFor()
  let wrong = 0
  await page.route('**/api/packages/sample/skills', (r) => { wrong++; return wrong < 3 ? r.fulfill({ contentType: 'application/json', body: texts.replace('Second text.', 'Wrong text.').replace(/"checksum":"\w+"/, `"checksum":"${'0'.repeat(64)}"`) }) : r.continue() })
  await page.getByRole('button', { name: 'Read the text of tone' }).click()
  await expect(page.locator('[data-texts-again]')).toBeVisible()
  await expect(page.getByText('Wrong text.')).toHaveCount(0)
  await expect(page.locator('[data-line=new]')).toContainText(['Second text.'])
  await page.unroute('**/api/packages/sample/skills')

  // The catalogue here is old. The server refuses, and nothing was installed.
  const old = await (await page.request.get('/api/catalogue')).json() as object
  await page.route('**/api/catalogue', r => r.fulfill({ json: old }))
  await sendPackage(other, { version: '1.2.0', skills: { tone: 'Third text.' } })
  await page.waitForTimeout(300)
  await page.getByRole('checkbox').click()
  page.once('request', r => { if (r.url().endsWith('/install')) void page.unroute('**/api/catalogue') })
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-changed]')).toContainText('Nothing was installed')
  await expect(page.locator('[data-name=About]')).toContainText('1.2.0')
  await expect(page.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false')
  expect(await installed(page, 'sample')).toBeUndefined()

  // The server says that a yes is missing, for example because this page is older than the server.
  await page.route('**/install', r => r.continue({ postData: JSON.stringify({ ...r.request().postDataJSON(), replace: [] }) }))
  await page.getByRole('checkbox').click()
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-changed]')).toContainText('This would replace your own text of the skill tone, so nothing was installed.')
  await expect(page.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false')
  await page.unroute('**/install')
  expect((await skillOf(page, id)).version).toBe(1)

  // Another file came in just before the click, so that one is not thrown away.
  const shown = (await (await page.request.get('/api/catalogue')).json() as { plugins: { id: string, checksum: string }[] }).plugins.find(p => p.id === 'sample')!.checksum
  let sent: unknown
  await page.route('**/discard', (r) => {
    sent = r.request().postDataJSON().checksum
    return r.continue({ postData: JSON.stringify({ ...r.request().postDataJSON(), checksum: 'a'.repeat(64) }) })
  })
  await page.locator('[data-throw-away]').click()
  await expect(page.locator('[data-changed]')).toContainText('Another file of this plugin waits now, so nothing was thrown away.')
  expect(sent).toBe(shown)
  await page.unroute('**/discard')
  await expect(page.locator('[data-throw-away]')).toBeEnabled()

  // The other one throws it away, and then a new one is installed there.
  await send(other, '/api/packages/sample/discard')
  await expect(page.locator('[data-not-found]')).toContainText('sample does not wait for an install any more.')
  await look(page, 'a package that is gone')
  await page.getByRole('link', { name: 'Open the plugins' }).click()
  await sendPackage(other, { skills: {} })
  await row(page, 'sample').getByRole('link').click()
  await page.locator('[data-install]').waitFor()
  await install(other, 'sample')
  await expect(page.locator('[data-gone]')).toHaveText('This plugin is installed now.')
  await sendPackage(other, { version: '2.0.0', skills: {} })
  await page.locator('[data-update]').waitFor()
  await expect(page.locator('[data-gone]')).toHaveCount(0)
  await install(other, 'sample')
  await expect(page.locator('[data-gone]')).toHaveText('The newer version does not wait any more. You have version 2.0.0.')
  await removePlugin(other, 'sample')
})

test('the server goes away and comes back, and a second try never counts twice', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/plugins/add')
  const ids: string[] = []
  page.on('request', r => { if (r.url().includes('/api/packages?')) ids.push(new URL(r.url()).searchParams.get('requestId')!) })
  // It arrives, but the answer does not.
  await onNextPost(page, '**/api/packages?*', async (r) => { await r.fetch(); await r.abort() })
  await chooseZip(page, zipOf({}))
  await expect(says(page)).toContainText('Not sent. The server cannot be reached.')
  await look(page, 'a lost connection')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-nobody-checked]')).toBeVisible()
  expect(ids).toHaveLength(2)
  expect(ids[0]).toBe(ids[1])
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toMatch(/sample|PK/)

  await onNextPost(page, '**/discard', r => r.abort())
  await page.locator('[data-throw-away]').click()
  await expect(page.locator('[data-name=Install] [role=alert]')).toContainText('Not thrown away.')
  await site.stop('SIGKILL')
  await expect(page.locator('[data-offline]')).toBeVisible()
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-name=Install] [role=alert]').first()).toContainText('Not installed.')
  await site.start()
  await tryNow(page)
  await page.locator('[data-name=Install]').getByRole('button', { name: 'Try again' }).first().click()
  await expect(page.locator('[data-todo-title]')).toBeVisible()
  // The same file once more is a new request, and not the old answer.
  await page.goto('/plugins/add')
  await chooseZip(page, zipOf({ version: '2.0.0' }))
  await page.locator('[data-update]').waitFor()
  await page.locator('[data-throw-away]').click()
  await page.locator('[data-add-plugin]').click()
  await chooseZip(page, zipOf({ version: '2.0.0' }))
  await expect(page.locator('[data-update]')).toBeVisible()
  expect(new Set(ids).size).toBe(3)
})

test('signed out in the middle: nothing is half done', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/plugins/add')
  await page.context().clearCookies()
  // The page can notice it before the choice, and then it is not there any more.
  await chooseZip(page, zipOf({}), 3000).catch(() => {})
  await expect(page).toHaveURL(/sign-in/)
  await typeSignIn(page, site)
  await expect(page).toHaveURL(/\/plugins\/add$/)
  expect(await inCatalogue(page, 'sample')).toBeUndefined()
  await chooseZip(page, zipOf({}))
  await page.locator('[data-install]').waitFor()
  await page.context().clearCookies()
  await page.locator('[data-install]').click({ timeout: 3000 }).catch(() => {})
  await expect(page).toHaveURL(/sign-in/)
  await typeSignIn(page, site)
  await expect(page.locator('[data-install]')).toBeEnabled()
  expect(await installed(page, 'sample')).toBeUndefined()
})
