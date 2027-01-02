// Plugins from a file that want to do harm, are broken or are far too large, and every state of their pages with the longest texts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { compare } from '../src/state/compare.ts'
import { ready } from './support/company.ts'
import { keyboard } from './support/keyboard.ts'
import { look } from './support/look.ts'
import { chooseFolder, chooseZip, copyOf, pluginFolder, sendPackage, zipOf } from './support/packages.ts'
import { inCatalogue, install } from './support/plugins.ts'
import { give, writeSkill } from './support/skills.ts'
import { LAPTOP, PHONE, expect, signIn, test } from './support/test.ts'
import { pressAll, type Screen } from './support/walk.ts'
import { pluginFiles } from '../../server/test/support/plugins.ts'

test.use({ program: 'real', timezoneId: 'Asia/Jakarta' })
const says = (page: Page) => page.locator('[data-choose-problem]')
/** Counts how often the page reads a file from the disk, and what it sends. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const read = Blob.prototype.arrayBuffer
    const w = window as unknown as { reads: number }
    w.reads = 0
    Blob.prototype.arrayBuffer = function () { w.reads++; return read.call(this) }
  })
  const sent: string[] = []
  page.on('request', r => { if (r.url().includes('/api/packages?')) sent.push(r.url()) })
  return { sent, reads: () => page.evaluate(() => (window as unknown as { reads: number }).reads) }
}

test('a comparison has every line of both texts, in order', () => {
  let seed = 7
  const random = (n: number) => { seed = seed * 48271 % 2147483647; return seed % n }
  for (let round = 0; round < 400; round++) {
    const text = () => Array.from({ length: random(9) }, () => 'abcd'[random(4)]).join('\n')
    const [a, b] = [text(), text()]
    const { rows, gone, come, more } = compare(a, b)
    expect(more).toBe(0)
    const [as, bs]: [string[], string[]] = [[], []]
    const [linesA, linesB] = [a.split('\n'), b.split('\n')]
    for (const r of rows) {
      if (typeof r === 'number') { const at = as.length; as.push(...linesA.slice(at, at + r)); bs.push(...linesB.slice(bs.length, bs.length + r)); continue }
      if (r.kind !== 'new') { as.push(r.text); expect(r.a).toBe(as.length) }
      if (r.kind !== 'old') { bs.push(r.text); expect(r.b).toBe(bs.length) }
    }
    expect([as.join('\n'), bs.join('\n')]).toEqual([a, b])
    expect(linesA.length - gone).toBe(linesB.length - come)
  }
  // Only what differs, and three lines around it.
  const many = Array.from({ length: 100 }, (_, i) => `line ${i}`)
  const found = compare(many.join('\n'), many.with(50, 'other').join('\n'))
  expect(found.rows.map(r => typeof r === 'number' ? r : r.kind[0]).join('')).toBe('47sssonsss46')
  // Two texts with nothing in common end soon.
  const from = Date.now()
  const far = compare(Array.from({ length: 200_000 }, (_, i) => `a${i}`).join('\n'), Array.from({ length: 200_000 }, (_, i) => `b${i}`).join('\n'))
  expect([far.gone, far.come, far.more]).toEqual([200_000, 200_000, 398_500])
  expect(Date.now() - from).toBeLessThan(5000)
})

test('HTML, script and Markdown in every text of a package stay text', async ({ page, site }) => {
  const bad = (n: string) => `<img src=x onerror="window.hit='${n}'"><script>window.hit='${n}'</script>**b** [l](javascript:hit=1)`
  await ready(page, site)
  const id = await writeSkill(page, { name: 'tone', body: bad('mine') })
  await give(page, id, 'Researcher')
  const made = {
    id: 'evil', version: '<b>1</b>', more: { displayName: bad('name').slice(0, 80), description: bad('about') },
    skills: { tone: bad('skill') }, files: { 'skills/tone/page.html': bad('file'), 'skills/tone/corpo.json': bad('form') },
    part: { publisher: '<i>Corpo</i><script>hit=1</script>', page: { title: '<b onclick=hit=1>x</b>', script: 'main.js', styles: [] }, needs: [{ id: 'not-there', reason: bad('reason') }], services: [{ address: 'https://api.example.com', reason: bad('service'), key: '<u>key</u>' }], programs: [{ name: '<s>p</s>', version: '<s>1</s>', reason: bad('program') }] },
  }
  await page.goto('/plugins/add')
  await chooseZip(page, zipOf(made, '<img src=x onerror=hit=1>.zip'))
  await page.locator('[data-nobody-checked]').waitFor()
  const clean = async (what: string) => {
    expect(await page.evaluate(() => (window as unknown as { hit?: string }).hit), what).toBeUndefined()
    expect(await page.locator('main').evaluate(e => e.querySelectorAll('img, script, b, i, u, s, strong, em, a[href^="javascript"]').length), what).toBe(0)
  }
  await expect(page.locator('[data-nobody-checked]')).toContainText('<img src=x onerror=hit=1>.zip')
  await expect(page.locator('[data-nobody-checked]')).toContainText('<i>Corpo</i>')
  await clean('the facts')
  await page.getByRole('button', { name: 'Read the text of tone' }).click()
  await expect(page.locator('[data-line=new]').first()).toBeVisible()
  await clean('the comparison')
  for (const name of ['New text', 'Your text']) {
    await page.getByRole('button', { name }).click()
    await expect(page.locator('[data-text]')).toContainText('<script>window.hit=')
    await clean(name)
  }
  await page.locator('[data-file="page.html"]').click()
  await expect(page.locator('[data-text]')).toContainText('<script>window.hit=\'file\'</script>**b** [l](javascript:hit=1)')
  await clean('a file')
  await page.goto('/plugins')
  await expect(page.locator('[data-plugin-row=evil]')).toContainText('<img src=x')
  await clean('the list')
})

for (const [name, text] of [['one line of 990,000 letters', 'x'.repeat(990_000)], ['990,000 line breaks', '\n'.repeat(990_000)], ['20,000 lines', 'a line of text with forty-nine letters in all ...\n'.repeat(19_500)]] as const) {
  test(`the largest skill can be read and compared: ${name}`, async ({ page, site }) => {
    await signIn(page, site)
    await writeSkill(page, { name: 'large', files: [{ path: 'data.txt', text: text.replaceAll('line', 'word').replace(/x{5}$/, 'yyyyy') }] })
    await sendPackage(page, { skills: { large: 'Do it.' }, files: { 'skills/large/data.txt': text } })
    const timed = async (what: string, work: () => Promise<unknown>) => {
      const from = Date.now()
      await work()
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))))
      console.log(`${name}, ${what}: ${Date.now() - from} ms`)
      expect.soft(Date.now() - from, what).toBeLessThan(5000)
    }
    await page.goto('/plugins/sample')
    await timed('open', async () => { await page.getByRole('button', { name: 'Read the text of large' }).click(); await page.locator('[data-skill-texts]').waitFor() })
    await timed('compare', async () => { await page.locator('[data-file="data.txt"]').click(); await expect(page.locator('[data-differences]')).toContainText('data.txt') })
    await timed('new text', async () => { await page.getByRole('button', { name: 'New text' }).click(); await page.locator('[data-text] pre').waitFor() })
    expect((await page.locator('[data-text] pre').evaluate(e => e.textContent!)).length).toBe(text.length)
    await timed('a yes', () => page.getByRole('checkbox').click())
    await expect(page.locator('[data-install]')).toBeEnabled()
  })
}

test('what is refused says why in its place, and another one can be chosen at once', async ({ page, site }) => {
  const { sent, reads } = await watch(page)
  await signIn(page, site)
  await page.goto('/plugins/add')
  const good = zipOf({})
  await chooseZip(page, { ...good, buffer: good.buffer.subarray(0, good.buffer.length - 40) })
  await expect(says(page)).toHaveText('The .zip file: This is not a .zip file, or a part of it is missing.')
  await expect(page.getByRole('button', { name: 'Choose a folder' })).toBeFocused()
  await look(page, 'a broken file')
  await chooseZip(page, { name: 'empty.zip', mimeType: '', buffer: Buffer.alloc(0) })
  await expect(says(page)).toContainText('This is not a .zip file')
  for (const id of ['morning-brief', 'web-search']) {
    await chooseZip(page, zipOf({ id }))
    await expect(says(page)).toHaveText('plugin.json: Corpo brings a plugin with this name itself.')
  }
  await chooseFolder(page, pluginFolder({ 'readme.md': 'x' }))
  await expect(says(page)).toContainText('plugin.json: It must be at the top')

  // What the systems leave in a folder is left out. Every other hidden file is refused by name.
  const dir = pluginFolder({ ...pluginFiles({ id: 'hidden' }), '.DS_Store': 'x', 'Thumbs.db': 'x', 'desktop.ini': 'x', 'skills/._x': 'x', '__MACOSX/a': 'x' })
  mkdirSync(join(dir, '.git'))
  writeFileSync(join(dir, '.git/config'), 'x')
  await chooseFolder(page, dir)
  await expect(says(page)).toHaveText('.git: Hidden files cannot be in a plugin.')
  await chooseFolder(page, pluginFolder({ ...pluginFiles({ id: 'many' }), ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`skills/a/${i}.md`, 'x'])) }))
  await expect(says(page)).toContainText('A plugin may have 200.')

  // Far too large: nothing is read and nothing is sent.
  const [before, asked] = [await reads(), sent.length]
  await chooseFolder(page, pluginFolder({ ...pluginFiles(), ...Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`node_modules/p${i % 50}/${i}.js`, 'x'])) }))
  await expect(says(page)).toHaveText('This folder has 3,004 files, most of them in node_modules. A plugin may have 200 files and 5 MB. Nothing was sent.')
  await look(page, 'a folder that is too large')
  await chooseFolder(page, pluginFolder({ ...pluginFiles(), 'skills/a/film.bin': Buffer.alloc(7_000_000) }))
  await expect(says(page)).toHaveText('This folder has 7.0 MB. A plugin may have 200 files and 5 MB. Nothing was sent.')
  await chooseZip(page, { name: 'film.zip', mimeType: 'application/zip', buffer: Buffer.alloc(7_000_000) })
  await expect(says(page)).toHaveText('This file has 7.0 MB. A plugin may have 200 files and 5 MB. Nothing was sent.')
  expect([await reads(), sent.length]).toEqual([before, asked])

  await chooseFolder(page, pluginFolder({ ...pluginFiles({ id: 'hidden' }), '.DS_Store': 'x', 'Thumbs.db': 'x', 'desktop.ini': 'x', 'skills/._x': 'x', '__MACOSX/a': 'x' }))
  await expect(page).toHaveURL(/\/plugins\/hidden$/)
  await expect(page.locator('[data-install]')).toBeEnabled()
})

test('ten packages wait: they are listed there, and after one is thrown away the same file goes through', async ({ page, site }) => {
  await signIn(page, site)
  for (let i = 0; i < 10; i++) await sendPackage(page, { id: `waits-${i}`, skills: {} })
  await page.goto('/plugins/add')
  await chooseZip(page, zipOf({}))
  await expect(says(page)).toHaveText('10 packages wait for an install already. Throw one away first.')
  await expect(page.locator('[data-waits]')).toHaveCount(10)
  await look(page, 'ten wait')
  await page.getByRole('button', { name: 'Throw away waits-3' }).click()
  await expect(page.locator('[data-waits]')).toHaveCount(9)
  await expect(page.locator('[data-waiting] [role=status]')).toHaveText('waits-3 was thrown away. There is room now.')
  await expect(page.locator('[data-send-again]')).toBeFocused()
  await look(page, 'nine wait')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/plugins\/sample$/)
  expect(await inCatalogue(page, 'waits-3')).toBeUndefined()
})

test('a browser that cannot choose a folder gets only the .zip file, and a plugin can be called add', async ({ page, site }) => {
  await page.addInitScript(() => { delete (HTMLInputElement.prototype as Partial<HTMLInputElement>).webkitdirectory })
  await page.setViewportSize(PHONE)
  await signIn(page, site)
  await page.goto('/plugins/add')
  await expect(page.getByRole('button', { name: 'Choose a .zip file' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Choose a folder' })).toHaveCount(0)
  await expect(page.locator('[data-folder]')).toHaveCount(0)
  await look(page, 'only a file')
  await chooseZip(page, zipOf({ id: 'add' }))
  await expect(page).toHaveURL(/\/plugins\/add\/about$/)
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-todo-title]')).toBeVisible()
  await page.goto('/plugins')
  await page.locator('[data-plugin-row=add]').getByRole('link').click()
  await expect(page.locator('[data-plugin-page]')).toBeVisible()
})

test('add, read, allow and install with the keyboard alone', async ({ page, site }) => {
  await ready(page, site)
  await give(page, await writeSkill(page, { name: 'example-tone' }), 'Researcher')
  const { tabTo, hidden } = keyboard(page)
  await page.goto('/plugins')
  await tabTo('Add a plugin')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Choose a folder' })).toBeFocused()
  const dialog = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await dialog).setFiles(copyOf('docs/plugins/example'))
  await expect(page.locator('[data-nobody-checked] h3')).toBeFocused()
  await tabTo('Replace my text of the skill example-tone')
  await page.keyboard.press('Space')
  await tabTo('Install')
  await tabTo('Read the text of example-tone')
  await page.keyboard.press('Enter')
  await page.locator('[data-skill-texts]').waitFor()
  await tabTo('New text')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-text]')).toContainText('Short sentences.')
  await page.locator('[data-nobody-checked] h3').focus()
  await tabTo('Install')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-todo-title]')).toBeFocused()
  expect(hidden).toEqual([])
})

for (const [size, viewport] of [['1440', LAPTOP], ['1280', { width: 1280, height: 800 }], ['768', { width: 768, height: 1024 }], ['390', PHONE]] as const) {
  test(`every state with the longest texts has no dead button and nothing cut, at ${size}`, async ({ page, site }) => {
    test.setTimeout(400_000)
    await page.setViewportSize(viewport)
    const long = (n: number) => 'Pflanzenbewaesserungsanlagenverordnung'.repeat(30).slice(0, n)
    const words = (n: number) => 'many words that go on '.repeat(200).slice(0, n).trim()
    const skill = `a${'b'.repeat(62)}`
    const deep = `${'deep/'.repeat(20)}${'n'.repeat(20)}.md`
    const everything = {
      more: { displayName: long(80), description: words(500) }, skills: { [skill]: `${words(800)}\n${long(900)}`, second: 'x' },
      files: { 'mcp.json': '{}', 'hooks.json': '{}', [`skills/${skill}/${deep}`]: words(300), [`skills/${skill}/${'p'.repeat(60)}.png`]: Buffer.from([0xff, 0xfe]) },
      part: { publisher: long(80), page: { title: long(60), script: 'main.js', styles: [] }, needs: [{ id: 'not-there', reason: words(200) }], services: [{ address: 'https://api.example.com', reason: words(200), key: long(60) }], schedule: { title: long(120), instructions: words(4000), time: '06:00', days: [1, 3], minutes: 1440, dollars: 100 } },
    }
    const file = `${long(200)}.zip`
    await ready(page, site)
    const id = await writeSkill(page, { name: skill, body: words(700) })
    for (const a of ['Researcher', 'Designer']) await give(page, id, a, { use: 'always' })
    await sendPackage(page, { id: 'update', ...everything, version: long(60), skills: {}, files: {} })
    await install(page, 'update')
    await sendPackage(page, { id: 'update', ...everything, version: `2${long(58)}`, part: { ...everything.part, data: ['briefs.read'] } }, file)
    await sendPackage(page, { id: 'longest', ...everything, version: long(60) }, file)
    for (let i = 0; i < 8; i++) await sendPackage(page, { id: `w${i}`, more: { displayName: long(80) }, skills: {} }, file)
    const read = async () => { await page.getByRole('button', { name: `Read the text of ${skill}` }).click(); await page.locator('[data-skill-texts]').waitFor() }
    const screens: Screen[] = [
      ['list', '/plugins', '[data-plugin-row=longest]'],
      ['choose', '/plugins/add', '[data-choose]'],
      ['newer', '/plugins/add?for=update', '[data-choose]'],
      ['refused', '/plugins/add', '[data-choose]', async () => { await chooseZip(page, zipOf({ id: 'one-more' }, file)); await expect(page.locator('[data-waits]')).toHaveCount(10) }],
      ['before', '/plugins/longest', '[data-replace] p:has-text("always")'],
      ['compare', '/plugins/longest', '[data-replace] p:has-text("always")', read],
      ['read', '/plugins/longest', '[data-replace] p:has-text("always")', async () => { await read(); await page.getByRole('button', { name: 'New text' }).click() }],
      ['update', '/plugins/update', '[data-replace] p:has-text("always")'],
      ['menu', '/plugins/update', '[data-replace] p:has-text("always")', () => page.locator('[data-more]').click()],
    ]
    for (const [name, path, there, open] of screens) {
      await page.goto(path)
      await page.locator(there).first().waitFor()
      await open?.()
      await look(page, `file longest ${name}`)
      const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter(e => e.checkVisibility() && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('.truncate, svg, .sr-only, select') && !e.querySelector('.truncate, .sr-only')).map(e => `${e.tagName} ${e.textContent!.trim().slice(0, 40)}`))
      expect.soft(cut, name).toEqual([])
    }
    if (size !== '1440' && size !== '390') return
    await page.route(/\/api\/(plugins\/.*\/(install|remove)|packages\/.*\/discard|sign-out)$/, r => r.abort())
    // Without the rest of the shell. A button that only opens the dialog of the browser changes nothing on the page, and the other tests use it.
    page.on('filechooser', () => {})
    const { dead, pressed } = await pressAll(page, screens, true)
    expect(dead.filter(d => !/: Choose a (folder|\.zip file)$/.test(d))).toEqual([])
    expect(pressed).toBeGreaterThan(40)
  })
}
