// The settings pages, the plugin page and the new project next to the approved design. Run like pairs.ts.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { makeProject, saveKeys, say, send } from '../support/company.ts'
import { SECOND } from '../support/outside.ts'
import { LAPTOP, PHONE, expect, signIn, test, untilState } from '../support/test.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/003-technical/index.html', import.meta.url))}`
test.use({ program: 'real', deviceScaleFactor: 1 })
const shot = async (page: Page, size: string, name: string, who: string) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(out, `${size}-${theme}-${name}-${who}.png`) })
  }
}
const PAGES: [name: string, design: string, app: string][] = [
  ['profile', '/settings/profile', '/settings/profile'], ['models', '/settings/models', '/settings/models'], ['limits', '/settings/limits', '/settings/limits'],
  ['secrets', '/settings/secrets', '/settings/secrets'], ['appearance', '/settings/appearance', '/settings/appearance'], ['plugin', '/plugins/web-search', '/plugins/web-search'],
  ['new-project', '/projects/new', '/projects/new'],
]

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`app ${size}`, async ({ page, site, browser }) => {
    await page.setViewportSize(viewport)
    const all = (name: string) => shot(page, size, name, 'app')
    await page.goto('/sign-in')
    await page.locator('[data-health]').waitFor({ state: size === '1440' ? 'visible' : 'attached' })
    await all('signin')
    await signIn(page, site)
    await page.locator('[data-add-key]').waitFor()
    await all('first-step')
    await page.goto('/settings/secrets')
    await page.locator('[data-key-form]').waitFor()
    await all('secrets-empty')
    await saveKeys(page)
    const project = await makeProject(page)
    await page.goto(`/projects/${project}`)
    await page.locator('[data-name="Empty project"]').waitFor()
    await all('empty-project')
    await say(page, 'Compare the tools, then write a brief')
    await untilState(page, SECOND, 'needs_you')
    await page.waitForTimeout(500)
    await all('chat')
    await send(page, '/api/keys/zai/test')
    await send(page, '/api/keys/tavily/test')
    const other = await browser.newPage({ baseURL: site.origin, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1' })
    await signIn(other, site)
    await other.close()
    for (const [name, , path] of PAGES) {
      await page.goto(path)
      await expect(page.locator('main h2').first()).toBeVisible()
      await expect(page.locator('[data-loading]')).toHaveCount(0)
      if (name === 'new-project') await page.getByLabel('Goal').fill('Write a welcome mail for new users')
      await all(name)
    }
    if (size === '390') {
      await page.goto('/settings')
      await all('settings')
      await page.locator('[data-account]').click()
      await all('account')
    }
  })

  test(`sketch ${size}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport })
    for (const [name, path] of [...PAGES, ['signin', '/signin'], ...size === '390' ? [['settings', '/settings']] : []] as [string, string][]) {
      await page.goto('about:blank')
      await page.goto(`${sketch}#${path}`)
      await page.waitForTimeout(500)
      if (name === 'new-project') await page.getByLabel('Goal').fill('Write a welcome mail for new users')
      await shot(page, size, name, 'sketch')
    }
    await page.close()
  })
}

/** The same parts measured in both. Prints what differs. Texts differ, so the width of a text is left out. */
const PARTS: Record<string, string[]> = {
  '/settings/profile': ['main header', 'main h1', 'main nav', 'main nav a[aria-current]', 'main nav a:not([aria-current])', 'main h2', '[data-name="Two-step sign-in"]', '[data-name="Two-step sign-in"] p', 'table.rows thead tr', 'table.rows th', 'table.rows tbody tr', 'table.rows td', 'table.rows button'],
  '/settings/models': ['main h2', 'main dl dt', 'main dl dd', 'table.rows thead tr', 'table.rows tbody tr', 'table.rows td'],
  '/settings/limits': ['main h2', 'main dl dd', '[data-name="Agents at once"]', '[role=group][aria-label="Agents working at once"]', '[role=group][aria-label="Agents working at once"] button', '[role=group][aria-label="Agents working at once"] span'],
  '/settings/secrets': ['main h2', 'table.rows thead tr', 'table.rows tbody tr', 'table.rows td'],
  '/settings/appearance': ['[role=radiogroup]', '[role=radio]', '[role=radio] > span:last-child', '[data-name="Text size in chats"]', '[data-name=Example]'],
  '/plugins/web-search': ['[data-name=About]', '[data-name=About] svg', '[data-name=About] h2', '[data-name=Access] li', '[data-name=Tools] th', '[data-name=Agents] li', '[data-name=Agents] [role=switch]', '[data-name=Agents] [role=switch] > span:last-child'],
  '/projects/new': ['[data-name=Goal]', '[data-name=Goal] h2', '[data-name=Goal] textarea', '[data-name=Goal] button', '[data-name=Agents] h3', '[data-name=Agents] li svg', '#pname', 'button[type=submit]'],
}
for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`numbers ${size}`, async ({ page, site, browser }) => {
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await saveKeys(page)
    const other = await browser.newPage({ baseURL: site.origin })
    await signIn(other, site)
    const design = await browser.newPage({ viewport })
    const measure = (p: Page, list: string[]) => p.evaluate(all => all.map(sel => {
      const e = [...document.querySelectorAll<HTMLElement>(sel)].find(x => x.checkVisibility() && x.getBoundingClientRect().width > 0)
      if (!e) return null
      const s = getComputedStyle(e)
      return { height: Math.round(e.getBoundingClientRect().height), font: `${s.fontFamily.split(',')[0]} ${s.fontSize}/${s.lineHeight} ${s.fontWeight}`, color: s.color, background: s.backgroundColor, padding: s.padding, border: `${s.borderTopWidth} ${s.borderBottomWidth} ${s.borderBottomColor}`, radius: s.borderRadius } as Record<string, unknown>
    }), list)
    for (const [path, list] of Object.entries(PARTS)) for (const theme of ['dark', 'light']) {
      await design.goto('about:blank')
      await design.goto(`${sketch}#${path}`)
      await page.goto(path)
      await page.locator('main h2').first().waitFor()
      await expect(page.locator('[data-loading]')).toHaveCount(0)
      for (const p of [design, page]) { await p.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark'); await p.waitForTimeout(400) }
      const [a, b] = [await measure(design, list), await measure(page, list)]
      list.forEach((part, i) => {
        const [x, y] = [a[i], b[i]]
        if (!x || !y) return console.log(`${size} ${theme} ${path} | ${part}: missing in the ${x ? 'app' : 'design'}`)
        for (const k of Object.keys(x)) if (x[k] !== y[k]) console.log(`${size} ${theme} ${path} | ${part}: ${k} ${x[k]} -> ${y[k]}`)
      })
    }
  })
}
