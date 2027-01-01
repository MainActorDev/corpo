// News feeds: the page of the plugin, and the skill "morning-brief" from the folder in this repository, given to an agent.
import { fileURLToPath } from 'node:url'
import type { AgentAnswer } from '../../server/src/api-types.ts'
import { ready } from './support/company.ts'
import { agentId, choose } from './support/skills.ts'
import { LAPTOP, PHONE, api, expect, test } from './support/test.ts'

test.use({ program: 'real' })
const SKILL = fileURLToPath(new URL('../../plugins/morning-brief/skills/morning-brief', import.meta.url))

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`an agent gets the feeds and the morning brief, and another source is added, on a ${size}`, async ({ page, site }, info) => {
    await page.setViewportSize(viewport)
    await ready(page, site)
    await page.goto('/company/skills/import')
    await choose(page, SKILL)
    await expect(page.locator('[data-import] h2').first()).toHaveText('morning-brief')
    await expect(page.locator('[data-problem], [data-blocked]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('[data-skill-page] h2').first()).toHaveText('morning-brief')

    const id = await agentId(page, 'Researcher')
    const agent = async () => (await api<AgentAnswer>(page, `/api/agents/${id}`)).agent
    await page.goto(`/company/${id}`)
    await page.locator('[data-access="News feeds"]').getByRole('switch').click()
    await expect.poll(async () => (await agent()).tools).toEqual(expect.arrayContaining(['read_feeds', 'hand_in_brief']))
    const skill = page.locator('[data-use="morning-brief"]')
    await page.locator('[data-others]').click()
    await skill.getByRole('switch').first().click()
    await skill.locator('[data-settings]').click()
    // The list is long, and there must be room for more.
    const sources = page.getByLabel('Sources, for morning-brief', { exact: true })
    const more = `${await sources.inputValue()} https://news.example/one-more-feed.xml`
    expect(more.length).toBeGreaterThan(500)
    await sources.fill(more)
    await sources.press('Enter')
    await expect.poll(async () => (await agent()).skills.find(s => s.name === 'morning-brief')!.values).toEqual({ sources: more })
    await page.screenshot({ path: info.outputPath('profile.png'), fullPage: true })

    // The way there from the menu: the list of all plugins.
    await page.goto('/projects')
    if (size === 'phone') {
      await page.locator('[data-account]').click()
      await page.getByRole('menuitem', { name: 'Plugins' }).click()
    }
    else { await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click() }
    await expect(page.locator('[data-name=Installed] [data-plugin-row]')).toHaveCount(2)
    await expect(page.locator('[data-name="Ready to install"] [data-plugin-row]')).toHaveCount(1)
    await expect(page.locator('[data-plugin-row=news-feeds]')).toContainText('Researcher')
    await expect(page.locator('[data-plugin-row=news-feeds]')).not.toContainText('No agent yet')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('menuitem')).toHaveCount(0)
    if (size === 'laptop') await expect(page.locator('nav[aria-label=Main] [aria-current=page]')).toHaveText('Plugins')
    await page.waitForTimeout(400)
    await page.screenshot({ path: info.outputPath('plugins.png') })
    await page.getByRole('link', { name: 'News feeds' }).click()
    await expect(page.locator('[data-plugin-page] h2')).toContainText('News feeds')
    await expect(page.locator('[data-name=Tools]')).toContainText('hand_in_brief')
    await expect(page.locator('[data-access=Researcher]').getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    // It has no search service, so nothing about searches or a key is shown.
    await expect(page.locator('[data-name=About]')).not.toContainText('Searches')
    await expect(page.locator('[data-no-key]')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('plugin.png') })
    await page.getByRole('link', { name: 'Back to the plugins' }).click()
    await expect(page).toHaveURL(/\/plugins$/)
  })
}
