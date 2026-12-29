// Pictures of the app next to the approved design. Not part of the test run.
// PAIRS=<out folder> npx playwright test --config e2e/pairs/config.ts
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, signIn, test, threadOf, untilState } from '../support/test.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/003-technical/index.html', import.meta.url))}`
const themes = ['dark', 'light'] as const

test.use({ pace: 2, deviceScaleFactor: 1 })
const shot = async (page: Page, size: string, theme: string, name: string, who: string) => {
  await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
  await page.waitForTimeout(250)
  await page.screenshot({ path: resolve(out, `${size}-${theme}-${name}-${who}.png`) })
}

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`app ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const all = async (name: string) => { for (const t of themes) await shot(page, size, t, name, 'app') }
    await page.goto('/sign-in')
    await page.locator('[data-health]').waitFor({ state: size === '1440' ? 'visible' : 'attached' })
    await all('signin')
    await signIn(page, site)
    const first = await threadOf(page, FIRST)
    const second = await threadOf(page, SECOND)
    await page.goto(first.path)
    await page.locator('[data-kind=tool]').first().waitFor()
    await shot(page, size, 'dark', 'thread-working', 'app')
    await page.goto(first.project)
    await page.locator('[data-entry]').first().waitFor()
    await shot(page, size, 'dark', 'chat-working', 'app')
    await page.goto(second.path)
    await page.locator('[data-waits]').waitFor()
    await all('not-started')
    await untilState(page, SECOND, 'needs_you')
    await page.goto(first.project)
    await page.locator('[data-entry]').first().waitFor()
    await all('chat')
    await page.goto(first.path)
    await page.locator('[data-finished]').waitFor()
    await all('thread-done')
    await page.locator('[data-state-of-step=failed] button').first().click()
    await all('step-failed')
    await page.goto(second.path)
    await page.locator('[data-need]').waitFor()
    await all('thread-question')
    await page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
    await all('stop')
    await page.goto(`${first.path}?file=${(await first.answer()).files[0]!.versionId}`)
    await page.locator('[data-markdown]').waitFor()
    await all('file')
    await page.goto('/needs')
    await page.locator('[data-need]').waitFor()
    await all('needs')
    if (size === '390') {
      await page.goto('/projects')
      await page.locator('[data-row]').first().waitFor()
      await all('projects')
    }
    await page.goto('/needs')
    await page.locator('[data-account]').click()
    await all('account')
  })

  test(`sketch ${size}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport })
    const go = async (route: string, name: string, then?: () => Promise<unknown>, both = true) => {
      await page.goto('about:blank')
      await page.goto(`${sketch}#${route}`)
      await page.waitForTimeout(500)
      await then?.()
      for (const t of both ? themes : ['dark']) await shot(page, size, t, name, 'sketch')
    }
    await go('/signin', 'signin')
    await go('/projects/landing/brief', 'thread-working', undefined, false)
    await go('/projects/landing', 'chat-working', undefined, false)
    await go('/projects/landing/post', 'not-started')
    await go('/projects/landing', 'chat')
    await go('/projects/landing/compare', 'thread-done')
    await go('/projects/landing/form', 'step-failed')
    await go('/projects/landing/examples', 'thread-question')
    await go('/projects/landing/compare?doc=comparison', 'file')
    await go('/needs', 'needs', () => page.evaluate(() => document.querySelector('[data-need=design]')?.nextElementSibling?.scrollIntoView()))
    if (size === '390') await go('/projects', 'projects')
    else await go('/needs', 'account', () => page.getByLabel('Your account').click())
    await page.close()
  })
}
