// The brief and the plugin pages next to the approved sketch 005, design A, with the same words at the same minute. Run like pairs.ts:
// PAIRS=<folder> npx playwright test --config e2e/pairs/config.ts plugins
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { longest, olderWords, today } from '../../../sketches/005-brief/src/texts.ts'
import { makeProject, saveKeys } from '../support/company.ts'
import { MORNING, inside, install, openPage, putBriefs, shelfOf } from '../support/plugins.ts'
import { agentId } from '../support/skills.ts'
import { LAPTOP, PHONE, expect, signIn, test } from '../support/test.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/005-brief/index.html', import.meta.url))}`
const DAY = 24 * 60 * 60_000
/** The minute of the sketch: Saturday, 2 January 2027, 07:30 in Jakarta. */
const NOW = Date.parse('2027-01-02T07:30:00+07:00')
test.use({ program: 'shelf', timezoneId: 'Asia/Jakarta', deviceScaleFactor: 1 })

/** Every text of a brief: where it is from the top left of the brief, how large, and how it looks. */
const texts = (root: Element) => {
  const o = root.getBoundingClientRect()
  return [...root.querySelectorAll('*')].filter(e => !e.closest('svg, .sr-only') && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim())).map(e => {
    const [r, s] = [e.getBoundingClientRect(), getComputedStyle(e)]
    return { text: [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent!.trim()).join(' ').slice(0, 40), box: [r.x - o.x, r.y - o.y, r.width, r.height].map(Math.round), font: `${s.fontSize}/${s.lineHeight} ${s.fontWeight} ${s.letterSpacing}`, colour: s.color }
  })
}
const theme = async (page: Page, dark: boolean) => {
  await page.evaluate(d => { localStorage.setItem('corpo.theme', d ? 'dark' : 'light') }, dark)
  await page.evaluate(d => document.documentElement.classList.toggle('dark', d), dark)
}
for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`app ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const shelf = shelfOf(site)
    shelf.morning()
    const shot = async (name: string) => {
      for (const dark of [true, false]) {
        await theme(page, dark)
        const frame = page.locator('[data-plugin-frame] iframe')
        if (await frame.count()) await inside(page).locator('html').evaluate((e, d) => e.classList.toggle('dark', d), dark)
        await page.waitForTimeout(300)
        await page.screenshot({ path: resolve(out, `${size}-${dark ? 'dark' : 'light'}-${name}-app.png`) })
        if (name === 'brief' || name === 'longest') writeFileSync(resolve(out, `${size}-${dark ? 'dark' : 'light'}-${name}-app.json`), JSON.stringify(await inside(page).locator('[data-brief]').evaluate(texts)))
      }
    }
    await signIn(page, site)
    await saveKeys(page)
    const project = await makeProject(page, 'News for the shop')
    await page.goto('/plugins')
    await expect(page.locator('[data-plugin-row]')).toHaveCount(3)
    await shot('plugins')
    await page.goto(`/plugins/${MORNING}`)
    await page.locator('[data-install]').waitFor()
    await shot('before')
    await install(page, MORNING)
    await page.locator('[data-todo-title]').waitFor()
    await shot('after')
    const agent = await agentId(page, 'Researcher')
    await site.stop()
    const usual = olderWords().map((w, i) => ({ ...w, at: NOW - 88 * 60_000 - (i + 1) * DAY }))
    putBriefs(site, project, agent, [{ ...today(), at: NOW - 88 * 60_000 }, ...usual])
    await site.start()
    await page.clock.setFixedTime(NOW)
    const frame = await openPage(page, MORNING)
    await frame.locator('[data-brief-title]').waitFor()
    await shot('brief')
    if (size === '1440') {
      await page.locator('[data-plugins-menu]').click()
      await page.locator('[data-submenu]').waitFor()
      await shot('submenu')
      await page.keyboard.press('Escape')
    }
    await frame.locator('html').evaluate(e => { e.scrollTop = 1e6 })
    await shot('brief-end')
    await site.stop()
    putBriefs(site, project, agent, [{ ...longest(), at: NOW - 60_000 }])
    await site.start()
    await openPage(page, MORNING)
    await frame.locator('[data-brief-title]').waitFor()
    await shot('longest')
  })
  test(`sketch ${size}`, async ({ page, trouble }) => {
    // The striped bar of the sketch is no part of the app.
    await page.setViewportSize({ width: viewport.width, height: viewport.height + 40 })
    for (const [name, at] of [['plugins', 'plugins?scene=new'], ['before', 'plugins/morning-brief?scene=fresh'], ['after', 'plugins/morning-brief?scene=installed'], ['brief', 'home'], ['longest', 'brief-longest']] as const) {
      for (const scheme of ['dark', 'light']) {
        await page.goto('about:blank')
        await page.goto(`${sketch}#/a/${at}${scheme === 'light' ? `${at.includes('?') ? '&' : '?'}theme=light` : ''}`)
        await page.waitForTimeout(700)
        await page.screenshot({ path: resolve(out, `${size}-${scheme}-${name}-sketch.png`) })
        if (name === 'brief' || name === 'longest') writeFileSync(resolve(out, `${size}-${scheme}-${name}-sketch.json`), JSON.stringify(await page.locator('[data-brief]').evaluate(texts)))
      }
    }
    trouble.elsewhere.length = 0
  })
}
