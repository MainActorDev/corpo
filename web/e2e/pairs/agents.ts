// The company, an agent and the hiring next to the approved design. Run like pairs.ts.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import type { AgentsAnswer, AgentAnswer } from '../../../server/src/api-types.ts'
import { send } from '../support/company.ts'
import { FIRST, LAPTOP, PHONE, SECOND, api, expect, signIn, test, untilState } from '../support/test.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/003-technical/index.html', import.meta.url))}`
test.use({ pace: 2, deviceScaleFactor: 1 })
const shot = async (page: Page, size: string, name: string, who: string) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(out, `${size}-${theme}-${name}-${who}.png`) })
  }
}

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`agents app ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const all = (name: string) => shot(page, size, name, 'app')
    const open = async (path: string, there: string) => { await page.goto(path); await page.locator(there).first().waitFor() }
    /** The same page from another place, for a screen of this size. */
    const down = async (what: string, name: string) => { await page.locator(what).first().evaluate(e => e.scrollIntoView()); await all(name) }
    await signIn(page, site)
    const { agents } = await api<AgentsAnswer>(page, '/api/agents')
    const id = (name: string) => agents.find(a => a.name === name)!.id
    await untilState(page, FIRST, 'working')
    await open('/company', '[data-company]')
    await all('company')
    await open(`/company/${id('Researcher')}`, '[data-profile]')
    await all('agent')
    await untilState(page, SECOND, 'needs_you')
    await open('/company', '[data-company]')
    await all('company-later')
    await down('[data-name=Today]', 'company-today')
    await open(`/company/${id('Researcher')}`, '[data-profile]')
    await all('agent-later')
    await down('[data-name="Tools"]', 'agent-side')
    await down('[data-name="Versions"]', 'agent-versions')
    await page.getByRole('button', { name: 'Show version 1' }).click()
    await page.locator('[data-old-version] pre').waitFor()
    await all('agent-old-version')
    await page.keyboard.press('Escape')
    await page.locator('[data-more]').click()
    await all('agent-menu')
    await page.keyboard.press('Escape')
    await page.locator('[data-edit]').click()
    await page.getByLabel('Instructions').fill('You compare options. Start with the answer.\n\nGive a link for each fact.')
    await all('agent-edit')
    const { agent } = await api<AgentAnswer>(page, `/api/agents/${id('Researcher')}`)
    await send(page, `/api/agents/${agent.id}`, { basedOn: agent.version, name: agent.name, about: 'Finds facts.', prompt: agent.prompt, department: agent.department, maxOutputTokens: agent.maxOutputTokens, limits: agent.limits })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.locator('[data-conflict]').waitFor()
    await all('agent-conflict')
    await page.getByRole('link', { name: 'Back to Company' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await all('agent-leave')
    await page.getByRole('button', { name: 'Leave' }).click()
    await open(`/company/${id('Copywriter')}`, '[data-paused]')
    await all('agent-paused')
    await open('/company/hire', '[data-hire]')
    await all('hire')
    await down('[data-name=Plugins]', 'hire-plugins')
    await down('[data-review]', 'hire-review')
    await page.locator('[data-choice=own]').click()
    await page.locator('[data-hire-button]').click()
    await all('hire-missing')
    await page.locator('[data-choice=template]').click()
    await page.getByLabel('Department').fill('Marketing')
    await page.locator('[data-hire-button]').click()
    await page.locator('[data-joined]').waitFor()
    await all('company-joined')
  })

  test(`agents sketch ${size}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport })
    const go = async (route: string, names: string[], then?: () => Promise<unknown>) => {
      await page.goto('about:blank')
      await page.goto(`${sketch}#${route}`)
      await page.waitForTimeout(500)
      await then?.()
      for (const name of names) await shot(page, size, name, 'sketch')
    }
    const down = (what: string) => () => page.locator(what).first().evaluate(e => e.scrollIntoView())
    await go('/company', ['company', 'company-later'])
    await go('/company', ['company-today'], down('[data-name=Today]'))
    await go('/company/engineer', ['agent', 'agent-later'])
    await go('/company/engineer', ['agent-side'], down('[data-name=Tools]'))
    await go('/company/engineer', ['agent-edit'], () => page.getByRole('button', { name: 'Edit', exact: true }).click())
    await go('/company/hire', ['hire'])
    await go('/company/hire', ['hire-plugins'], down('[data-name=Plugins]'))
    await go('/company/hire', ['hire-review'], down('[data-review]'))
    await go('/company/hire', ['company-joined'], () => page.locator('[data-review] button').first().click())
    await page.close()
  })
}
