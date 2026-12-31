// The skills next to the picked design A. Run like pairs.ts. The demo has the same skills as the sketch.
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { sampleImport } from '../../../sketches/004-skills/src/data.ts'
import { send } from '../support/company.ts'
import { agentId, allSkills, changeSkill, choose, folder, main, PNG, skillNamed } from '../support/skills.ts'
import { FIRST, LAPTOP, PHONE, SECOND, signIn, test, theProject, threadOf, untilState } from '../support/test.ts'

const out = process.env.PAIRS!
const sketch = `file://${fileURLToPath(new URL('../../../sketches/004-skills/index.html', import.meta.url))}`
test.use({ pace: 0.3, deviceScaleFactor: 1 })
const shot = async (page: Page, size: string, name: string, who: string) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(out, `${size}-${theme}-${name}-${who}.png`) })
  }
}
const down = (page: Page, what: string) => page.locator(what).first().evaluate(e => e.scrollIntoView())

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`skills app ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    const all = (name: string) => shot(page, size, `skills-${name}`, 'app')
    const open = async (path: string, there: string) => { await page.goto(path); await page.locator(there).first().waitFor() }
    await signIn(page, site)
    await untilState(page, SECOND, 'needs_you')
    const at = async (name: string) => `/company/skills/${(await skillNamed(page, name)).id}`
    const tone = await at('tone-of-voice')
    await open('/company/skills', '[data-skill]')
    await all('list')
    await open(tone, '[data-skill-page]')
    await all('skill')
    await down(page, '[data-name=Agents]')
    await page.locator('[data-use="Product Manager"] [data-settings]').click()
    await all('skill-agents')
    await down(page, '[data-name=Versions]')
    await all('skill-versions')
    await page.getByRole('button', { name: 'Show version 1' }).click()
    await page.locator('[data-old-version] pre').first().waitFor()
    await all('old-version')
    await page.keyboard.press('Escape')
    await page.locator('[data-more]').click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    await all('remove')
    await open(`${tone}?edit=1`, '[data-editor]')
    await all('edit')
    await open('/company/skills/new', '[data-editor]')
    await all('new')
    await open(await at('seo-basics'), '[data-problem]')
    await all('problem')
    await open(`${await at('seo-basics')}?edit=1`, '[data-read]')
    await all('problem-edit')
    await open(await at('interview-notes'), '[data-skill-page]')
    await all('unused')
    await open('/company/skills/import', '[data-choose]')
    await all('choose')
    const [hidden, hidden2] = ['\u200b'.repeat(11), '\u200b'.repeat(3)]
    await choose(page, folder({
      'SKILL.md': main(sampleImport.name, sampleImport.body.replace('Find every', `Find${hidden} every`), sampleImport.description),
      ...Object.fromEntries(sampleImport.files.map(f => [f.path, f.path.endsWith('.md') ? f.text.replace('200: fine', `200:${hidden2} fine`) : f.text])),
      'assets/example-report.png': PNG, 'assets/old-reports.zip': Buffer.from([0x50, 0x4B, 3, 4, 0xFF, 0xFE]), 'data/all-links.csv': 'x'.repeat(2_400_000),
    }, sampleImport.name))
    await page.locator('[data-import]').waitFor()
    await all('import')
    await open('/company/skills/import', '[data-choose]')
    await choose(page, folder({ 'readme.md': 'No head.\n', 'b.md': 'x' }))
    await page.locator('[data-blocked]').waitFor()
    await all('import-blocked')

    await open(`/company/${await agentId(page, 'Product Manager')}`, '[data-agent-skills]')
    await down(page, '[data-agent-skills]')
    await all('agent')
    await open('/company/hire', '[data-hire-skills]')
    for (const name of ['tone-of-voice', 'landing-page-copy']) await page.getByRole('checkbox', { name }).click()
    await page.locator('[data-use="tone-of-voice"] [data-kind=always]').click()
    await down(page, '[data-hire-skills]')
    await all('hire')
    await down(page, '[data-review]')
    await all('hire-review')
    await open((await threadOf(page, FIRST)).path, '[data-finished]')
    await page.locator('[data-steps]').evaluate(e => e.lastElementChild!.scrollIntoView({ block: 'center' }))
    await all('thread-none')
    const { threads } = await theProject(page)
    const { questions } = await (await page.request.get('/api/questions')).json() as { questions: { id: string }[] }
    await send(page, `/api/questions/${questions[0]!.id}/answer`, { answer: 'Developers' })
    const design = threads.at(-1)!
    await untilState(page, design.title, 'needs_you')
    await open((await threadOf(page, design.title)).path, '[data-steps]')
    const step = page.locator('[data-step]').filter({ hasText: 'Opened the skill' }).locator('button').first()
    await step.click()
    await page.locator('[data-opened-skill]').waitFor()
    await page.waitForTimeout(300)
    await page.locator('[data-opened-skill]').evaluate(e => e.scrollIntoView({ block: 'center' }))
    await all('thread')
    await open(`${tone}?edit=1`, '[data-editor]')
    await page.getByLabel('Name', { exact: true }).fill('our-voice')
    await changeSkill(page, (await skillNamed(page, 'tone-of-voice')).id, { description: 'Another.' })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.locator('[data-conflict]').waitFor()
    await all('conflict')
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.locator('[data-skill-page]').waitFor()
    for (const s of await allSkills(page)) await send(page, `/api/skills/${s.id}/remove`)
    await open('/company/skills', '[data-first]')
    await all('empty')
  })

  test(`skills sketch ${size}`, async ({ browser }) => {
    // The striped bar of the sketch stands above the app.
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height + 45 } })
    const go = async (screen: string, name: string, then?: () => Promise<unknown>) => {
      await page.goto('about:blank')
      await page.goto(`${sketch}#/a/${screen}`)
      await page.waitForTimeout(500)
      await then?.()
      await shot(page, size, `skills-${name}`, 'sketch')
    }
    for (const s of ['list', 'empty', 'skill', 'edit', 'new', 'choose', 'import', 'agent', 'hire', 'problem', 'unused', 'remove']) await go(s, s)
    await go('skill', 'skill-agents', async () => { await down(page, '[data-name=Agents]'); await page.locator('[data-use="Product Manager"] [data-settings]').click() })
    await go('skill', 'skill-versions', () => down(page, '[data-name=Versions]'))
    await go('skill', 'old-version', () => page.getByRole('button', { name: 'Show version 1' }).click())
    await go('company/skills/seo-basics?edit=1', 'problem-edit')
    await go('hire', 'hire-review', () => down(page, '[data-review]'))
    await go('none', 'thread-none')
    await go('thread', 'thread', () => page.locator('[data-step]').filter({ hasText: 'Opened the skill' }).locator('button').first().click())
    await page.close()
  })
}
