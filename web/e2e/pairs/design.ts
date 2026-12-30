// The pages of the Designer, the files and a request next to the approved design. Run like pairs.ts.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { LAPTOP, PHONE, SECOND, expect, signIn, test, theProject, untilState } from '../support/test.ts'
import { untilAsked, untilShown } from '../support/design.ts'
import { say, send } from '../support/company.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/003-technical/index.html', import.meta.url))}`
test.use({ pace: 0.3, deviceScaleFactor: 1 })
const shot = async (page: Page, size: string, name: string, who: string) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(out, `${size}-${theme}-${name}-${who}.png`) })
  }
}

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`design app ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const all = (name: string) => shot(page, size, name, 'app')
    await signIn(page, site)
    await untilState(page, SECOND, 'needs_you')
    await page.goto('/needs')
    await page.getByRole('button', { name: 'Developers' }).click()
    const d = await untilAsked(page)
    await page.locator('[data-small-pictures] img').first().waitFor()
    await all('decide-needs')
    await page.goto(d.project)
    await page.locator('[data-small-pictures] img').first().waitFor()
    await all('decide-chat')
    await page.goto(d.thread)
    await page.locator('[data-panel] [data-decision]').waitFor()
    await all('decide-thread')
    await page.goto(d.path)
    await untilShown(page)
    await all('decide-open')
    await page.getByRole('button', { name: 'Pick A', exact: true }).click()
    await all('decide-confirm')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Neither, give feedback' }).click()
    await page.getByLabel('Your feedback').fill('Fewer words, please')
    await page.waitForTimeout(600)
    await all('decide-neither')
    await page.keyboard.press('Escape')
    await page.goto(`${d.project}/files`)
    await page.locator('[data-result]').first().waitFor()
    if (size === '1440') await untilShown(page, 1)
    await all('files')
    await page.goto(`${d.project}/files?file=${(await d.answer()).decision.directions[0].versionId}`)
    await untilShown(page, 1)
    await all('file-page')
    // Without the second address and without pictures.
    const answer = await d.answer()
    await page.route(`**/api/decisions/${d.id}`, r => r.fulfill({ json: { ...answer, decision: { ...answer.decision, looked: false, directions: answer.decision.directions.map(x => ({ ...x, pictures: [] })) } } }))
    await page.goto(d.path)
    await untilShown(page)
    await all('decide-nopictures')
    await page.unroute(`**/api/decisions/${d.id}`)
    await send(page, `/api/decisions/${d.id}/answer`, { pick: 'A' })
    await page.goto(d.path)
    await untilShown(page, 1)
    await all('decide-picked')
    await page.goto(d.project)
    await say(page, 'Find out what others charge')
    await expect(page.locator('[data-decided-step]')).toBeVisible()
    await page.waitForTimeout(500)
    await all('request')
    expect((await theProject(page)).threads.length).toBe(5)
  })

  test(`design sketch ${size}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport })
    const go = async (route: string, name: string, then?: () => Promise<unknown>) => {
      await page.goto('about:blank')
      await page.goto(`${sketch}#${route}`)
      await page.waitForTimeout(500)
      await then?.()
      await page.waitForTimeout(300)
      await shot(page, size, name, 'sketch')
    }
    const decide = '/projects/landing/decide'
    await go('/needs', 'decide-needs')
    await go('/projects/landing', 'decide-chat')
    await go('/projects/landing/design', 'decide-thread')
    await go(decide, 'decide-open')
    await go(decide, 'decide-nopictures')
    await go(`${decide}?neither=1`, 'decide-neither', () => page.getByLabel('Your feedback').fill('Fewer words, please'))
    await go('/projects/landing/files', 'files')
    await go('/projects/landing/files?doc=comparison', 'file-page')
    await go('/projects/landing', 'request')
    await go(decide, 'decide-picked', () => page.locator('[data-choose=A]').first().click())
    await page.close()
  })
}
